# Kron — Manual

Kron is a systems language for programs that must not crash on bad memory or
race between threads, and must run without a runtime underneath. It compiles
to native code for Windows x86-64, Linux x86-64, Linux ARM64 and macOS on
Apple silicon, and to WebAssembly for a web page, from one source, with one
command.

What it solves:

- **Memory errors become failures you can handle.** An index out of range, a
  slice of a freed arena, an allocation that does not fit: the function stops
  and returns 0, and its caller asks `failed()`. Nothing reads or writes
  memory it should not.
- **Data races are compile errors.** Code that can run in a thread may only
  touch globals declared `shared`; anything else is refused at compile time.
- **Raw access is fenced.** Memory by address and calls into the system only
  compile inside `raw { }`, so the dangerous lines are the ones you can see.
- **No dependencies.** No C library, no runtime to install. The executable
  talks to the system directly.
- **A failure says where it came from.** It names the function and line
  where it happened and every call that led there.

---

## 1. Getting started

```
kronc.exe program.kr                           program.exe   (Windows)
kronc.exe program.kr --target=linux            program       (Linux x86-64)
kronc.exe program.kr --target=linux-arm64      program       (Linux ARM64)
kronc.exe program.kr --target=macos            program       (macOS, Apple silicon)
kronc.exe program.kr --target=web              program.wasm, program.html, kron_web.js
```

| Option | Effect |
|---|---|
| `-o path` | where to write the result |
| `-S` | write the assembly instead of the executable |
| `--check` | check the program, write nothing (what the editor uses on save) |
| `--window` | Windows: no console window behind the program (for `std_window`) |
| `--target=windows \| linux \| linux-arm64 \| macos \| web \| krn \| bare \| uefi` | the platform |

### A first program

Every file has three parts: its name, what it imports, what it defines.

```
kron_program
kron_domain hello;
kron_imports
kron_definitions

fn main() {
    print("Hello from Kron");
    print(42);
    print(2.5);
    return 0;
}
```

Output:

```
Hello from Kron42
2.500000
```

`print` of a number ends the line; `print` of a string does not. Execution
starts at `main`.

---

## 2. Types

| Name | Alias | Meaning |
|---|---|---|
| `int8` `int16` `int32` `int64` | `i8` `i16` `i32` `i64` | signed integers |
| `uint8` `uint16` `uint32` `uint64` | `u8` `u16` `u32` `u64` | unsigned integers |
| `real32` `real64` | `f32` `f64` | reals (arithmetic is done in double precision; an `f32` in an array or a struct is stored in four bytes) |
| `bool` | | `true` / `false` |
| `text` | | a text that grows: prints as its words, `==` compares, `+` joins (section 10) |
| `list<T>` `map<T>` | | a list, a map from texts to values; `T` is `i64`, `f64` or `text` (section 10) |
| `fn(T1, T2) -> R` | | a function as a value (section 5) |
| `stream` | | an address and a length: `s.bytes`, `s.len` |
| `slice<i64>` `slice<f64>` | | a checked view into an arena (section 8) |
| `ptr<T>` | | a raw pointer; inside `raw`, `*p` reads and `*p = v` writes a `T` |

Unsigned types compare, divide and shift as unsigned, in variables, fields and
return values.

### Declarations

```
var count: i64 = 0;
var ratio: f64 = 1.5;
var grid: [i64; 100];                 // an array of 100
var v: [i64; 4] = [10, 20, 30, 40];   // an array literal
const LIMIT: i64 = 64;
```

`var x = f();` takes its type from what it is given: a text, a list, a
function... A `var` outside any function is a global: it lives for the whole
program and starts at zero (a global can start from any expression; those
that are not constants are computed when `main` begins). Large arrays belong there; a local array of tens of thousands
of elements does not fit on the stack. A global array can start from
numbers written out, which are data in the program; the elements not given
are zero:

```
var primes: [i64; 100] = [2, 3, 5, 7, 11];
var mask: [u8; 4] = [0xFF, 0x0F, 0, -1];
```

A `"..."` is a `stream`, its address and its length, wherever one is expected:
declared, assigned, passed or returned. A global struct, stream or array may
begin with any value of its type, a call's result too: it is given when `main`
begins, in the order they are written.

A call through a variable that holds no function fails (`failed()`), as an
index out of range does.

A whole array takes `[a, b, c]` or another array of the same type and length,
when it is declared and later; the elements not given become zero, and the
values may read the array itself:

```
v = [v[1], v[0]];
var m: [[i64; 3]; 2] = [[1, 2, 3], [4, 5, 6]];
var copy: [[i64; 3]; 2] = m;
```

More values than elements, or a single number, is an error. An array
parameter takes a declared array, not `[a, b, c]` written in the call.

Outside a `"..."` text and a `//` comment, a program is letters, digits,
`_`, blanks and Kron's operators; any other character (`@`, `#`, an `é`) is
an error at its line and column.

Every element of an array takes the width of its type: a `[u8; 4096]` is
4096 bytes, a `[i32; 100]` 400, a `[f32; 3]` 12. `&buf[0]` of a `[u8; N]`
is therefore a real byte buffer, which files, the network and the system
take as it is. An array passed to a function must have the element type
its parameter declares; the compiler checks it.

Reals can be written with an exponent: `1.5e3`, `2e-6`, `1e300`.

### Structs and enums

```
struct Vec3 {
    x: f64;
    y: f64;
    z: f64;
}

enum Color {
    Red,            // 0
    Green,          // 1
    Blue = 10,      // 10
    Violet          // 11
}

var p: Vec3;
p.x = 1.0;
print(Color.Blue);
```

Structs are passed by value. Enums and structs may be declared after they are
used.

A field its struct does not have, or a member its enum does not have, is an
error that names both and lists what there is. A field is read from a variable
declared with its struct, an element of an array of them, or a `ptr<S>`: the
result of a call, or an element of a list, goes to a variable first.

### Conversions

```
d = n as f64;          // integer to real
i = d as i64;          // real to integer, towards zero
b = big as u8;         // narrowing keeps the low bits
```

Without `as` the same happens wherever a value goes: a real given to an
integer -- a variable, a field, an element, a parameter -- is truncated
towards zero, an integer given to a real is converted, and `var x = 2.5;`
is a real. A comparison is a bool whatever it compares.

`sizeof(T)` gives the size of a type at compile time: `sizeof(Vec3)` is 24.

---

## 3. Control flow

```
if a < b {
    ...
} else {
    ...
}

while count > 0 {
    count = count - 1;
}

for var i: i64 = 0; i < 10; i = i + 1 {
    print(i);
}

switch k {
    case 1: { print(11); }
    case 2: { print(22); }
    default: { print(0); }
}
```

`break` and `continue` work inside loops. `switch` takes a variable; the cases
are constants, enum members included.

---

## 4. Operators

| Group | Operators |
|---|---|
| Arithmetic | `+` `-` `*` `/` `%`, unary `-` (`%` of reals: the remainder, with the sign of the left side) |
| Comparison | `<` `>` `<=` `>=` `==` `!=` |
| Logical | `&&` `\|\|` (short-circuit), `!` |
| Bits | `&` `\|` `^` `~` `<<` `>>` (`>>` is logical on unsigned types), on integers only |
| Compound | `+=` `-=` `*=` `/=` `^=` |
| Address | `&x`, `&f` (a function) |

---

## 5. Functions

```
fn area(w: f64, h: f64) -> f64 {
    return w * h;
}
```

- Up to sixteen parameters, integers, reals, structs and arrays.
- Arrays are passed by address: a write through the parameter is seen by the
  caller.
- Calling a function that does not exist is a compile error, and so is
  defining one twice in a file: the error is at the second definition, with
  its file and line.

### Several results

A function can give back up to six values:

```
fn divide(a: i64, b: i64) -> (i64, i64) {
    return a / b, a % b;
}

var q, r = divide(17, 5);       // 3 and 2
q, r = divide(100, 7);          // into variables that exist
var _, rest = divide(9, 4);     // _ skips one
print(divide(8, 2));            // used once, a call gives its first result
```

The results can be of different types: `-> (text, i64, f64)`.

### Functions as values

A function's name is a value, and so is a function written where a value
goes. It keeps the values of the variables around it that it uses, as they
were when it was made:

```
fn apply(f: fn(i64) -> i64, x: i64) -> i64 {
    return f(x);
}

fn make_adder(n: i64) -> fn(i64) -> i64 {
    return fn(x: i64) -> i64 { return x + n; };
}

fn main() {
    var add10 = make_adder(10);
    print(add10(1));                                        // 11
    print(apply(fn(x: i64) -> i64 { return x * x; }, 7));    // 49
    var k: i64 = 100;
    var plus_k = fn(x: i64) -> i64 { return x + k; };
    k = 1;
    print(plus_k(5));                                       // 105: it kept 100
    return 0;
}
```

A value of type `fn(...)` can be a parameter, a result, a variable, a global
or a struct field; a function kept in a field, an array or a list is called through a variable,
`var f = op.run; f(x)`. `thread_start` takes a function name as it is:
`thread_start(worker, 5)`.

---

## 6. Failures

A function that cannot do its job says so with `fail`:

```
fn reserve(available: i64, requested: i64) -> i64 {
    if available < requested {
        fail "arena out of space" hint "raise size_bytes";
    }
    return requested;
}
```

It returns at once with 0. The caller asks `failed()`, which reads the failure
and clears it; `print_fail()` prints the cause and the hint:

```
p = reserve(100, 4096);
if failed() {
    print_fail();
}
```

The checks the compiler adds — array bounds, slices — fail the same way. Each
thread has its own failure state. A failure nobody read is printed when the
program ends.

`print_fail()` also says where it happened and how the program got there:
the function and line of the failure, then each call that led to it.

```
fail: index out of range
hint: the index has to go from 0 to the array size minus one
  at leaf (shop.kr:19)
  called from middle (shop.kr:23)
  called from main (shop.kr:48)
```

**The first failure is kept.** While a failure has been neither read by
`failed()` nor shown by `print_fail()`, the ones that follow it -- a caller
failing because what it called did -- do not replace it: they are counted,
and the last one's message is kept, so the cause comes first:

```
fail: pool full
hint: a bigger pool
  at pool (train.kr:16)
  called from add_row (train.kr:20)
  called from main (train.kr:25)
and 3 more after it, the last: add_row: b must be 1 x cols
```

Once read or shown, the next failure is the one kept.

A number from a text that may be no number: `text_to_int_or(x, otherwise)`
and `text_to_real_or(x, otherwise)` give `otherwise` for `""` or `"12a"`
and never fail, so nothing is left for a later `failed()` to find.

A failure inside the standard library names the library's line first and
then the program's own calls, so it is clear which of them it was. The
record costs nothing while nothing fails: the lines are a table the program
carries, read only when a failure is printed.

---

## 7. Threads

```
shared var counter: i64;

fn adder(arg: i64) -> i64 {
    lock_take(0);
    counter = counter + arg;
    lock_give(0);
    return 0;
}

fn main() {
    lock_init(0);
    var h: i64 = thread_start(&adder, 5);
    thread_wait(h);
    print(counter);
    return 0;
}
```

| Built-in | Purpose |
|---|---|
| `thread_start(&fn, arg)` | start a thread, one argument; returns its handle |
| `thread_wait(h)` | wait for it to end (once per thread) |
| `thread_yield()` | let another thread run |
| `lock_init(n)` `lock_take(n)` `lock_give(n)` | numbered locks: programs use 0 to 7 (channels take 8 to 15, the library 16 to 31) |
| `cpu_count()` | processors available |

A function that runs in a thread, or anything it calls, may only touch
`shared` globals and constants. The compiler checks this. A call through a
function value (`task_for`'s job, a hook) can reach only the functions used
as values that take the same arguments -- as many, with the reals in the
same places -- so a hook of another shape is not code that runs in a
thread. When the value is in a global or a parameter that only ever takes
functions by their names (`task_for`'s job: what is given to `task_for`),
the call reaches only those: a class's callbacks of the same shape, kept in
fields and lists, are not code that runs in task_for's threads. This holds
in a program that exports functions too (an app built on `std_app`): an
exported function's parameters are taken as unknown, and nothing else. A fn
written as a value (`fn(x: i64) -> i64 { ... }`) is checked like any
function.

Channels (`std_chan.kr`) pass values between threads without touching locks:

```
var got: [i64; 1];
var c: i64 = chan_new(16);
chan_send(c, 42);
chan_recv(c, got);       // got[0] is 42
```

---

## 8. Memory without addresses: arenas and slices

`std_arena.kr` hands out memory as slices. A slice checks every access: the
index must be inside it, and its arena must not have been freed since.

```
var a: i64 = arena_new(64);
var v: slice<i64> = arena_slice(a, 3);
v[0] = 5;
print(v[3]);             // 0, and failed() is 1: outside the slice
arena_free(a);
print(v[0]);             // 0, and failed() is 1: the arena is gone
```

An arena takes its memory from the system when it is made, as big as asked:
up to 32 GB (4294967295 words of 8 bytes), and as much as the system gives;
more fails with "arena too big". Freeing an arena keeps its memory for new
slices, as before. 256 arenas live at once.

`slice<f64>` holds reals in the same 8-byte slots. `slice<f32>` holds them
in 4 bytes each, half the memory, rounded to f32 when stored:

```
var a: i64 = arena_new(268435456);            // 2 GB
var w: slice<f32> = arena_slice_f32(a, 500000000);
w[0] = 0.5;
print(w[0] * 2.0);                            // 1.000000
```

Weights of a network fit: an arena of 32 GB holds 8.5 billion of them. An
`i64` access to a `slice<f32>` (or the other way round) fails, as an index
outside would. `gpu_buffer_write_slice` and `gpu_buffer_read_slice` move a
run of one to and from the graphics card in one block.

---

## 9. Raw access

Memory by address and calls into the system compile only inside `raw { }`:

```
raw {
    var p: i64 = &buf;
    poke8(p, 75);
    print(peek8(p));
}
```

| Inside `raw` | Purpose |
|---|---|
| `peek8/16/32(addr)` `poke8/16/32(addr, v)` | memory by address |
| `syscall(n, ...)` | a Linux system call, Linux x86-64 numbering on every Linux |
| `dll_load("x.dll")` `dll_proc(lib, "name")` | a Windows library function, called with `call ptr(args)`: the Windows convention, any number of integer arguments |

---

## 10. Texts, lists and maps

Programs that handle text and collections need no `raw`: `std_text.kr`,
`std_list.kr` and `std_map.kr` give texts that grow, lists that grow and
maps from text keys to values, and the types `text`, `list<T>` and `map<T>`
let them be written as values.

```
kron_imports
acquire_domain "std_map.kr";         // brings std_text and std_list too
kron_definitions

fn greet(who: text) -> text {
    return "Hello, " + who + "!";
}

fn main() {
    var name: text = "Gerson";
    print(greet(name) + " " + 31);                // Hello, Gerson! 31
    if name == "Gerson" {
        text_add(name, " Sh");
    }

    var words = text_split("pear apple fig", " ");
    text_sort(words);                             // list_sort orders numbers
    print(words);                                 // ["apple", "fig", "pear"]

    var nums: list<i64> = [3, 1, 2];
    nums[0] = 7;
    for n in nums {
        print(n);
    }

    var ages: map<i64>;
    ages["ana"] = 31;
    print(ages["ana"]);                           // 31
    print(ages);                                  // {"ana": 31}
    print(map_get_or(ages, "eva", -1));           // -1
    return 0;
}
```

- A `text` prints as its words; `==` and `!=` compare the bytes; `+` joins
  texts, string literals and reals into a new text. An integer is joined by
  name, `"$" + text_from_int(n)`: `text + n` with an integer `n` is an
  error, since an `i64` may be a text kept in an integer and would be
  written out as its handle. Declared from
  a literal, a `text` is a text of its own that `text_add` can grow.
- A text the compiler makes for a call -- `"$" + text_from_int(n)`, or a `"..."` given to
  a `text` parameter -- is lent when the function only reads it: the
  literal goes as it is, the joined text is freed when the call returns.
  `draw("$" + text_from_int(n))` in a loop takes no memory (the new text of
  `text_from_int` is freed once joined). A function that keeps what it
  is given -- in a global, a field, a list, or by returning it -- gets a
  text of its own, as a variable does. The compiler works out which
  functions only read; reading the bytes through `text_cstr` counts.
- A text local that the function only reads, changes with `text_add` and
  its kin, or passes to functions that only read, owns the texts it is
  given (a `"..."`, a joined text, a new text): each one is freed when the
  local is written again -- a `var` in a loop each round -- and the last
  when the function returns, unless `return t;` gives it to the caller. Written once with a `"..."` and never
  changed, it is the `"..."` itself and no text is made. A local whose
  text goes into a global, a field, a list or another name
  keeps it, and the program frees it with `text_free`.
- A function of the program that changes a text it is given
  (`fn row(t: text, n: i64)` with `text_add(t, ...)` inside) and does not
  keep it leaves it the caller's: a local given to it is freed as any other.
- A new text is one nobody else holds: what std_text's makers give
  (`text_from_int`, `text_upper`, ...), what `file_read_all`,
  `file_read`, `file_read_line`, `env_get`, `os_cwd`, `os_run_output`,
  `time_text` and `time_date_text` give, and what a function of the
  program declared `-> text` gives when every one of its returns is a new
  text: a join, a call of such a function, or a local every write of
  which is one (or a `"..."`) and that is never kept or given to another
  name; a `return "";` among them gives a copy, a new text too. A function that returns a global, an element of a list, or a text
  it also kept gives no new text, and nothing it gives is freed. A new
  text passed straight to a function that only reads it
  (`ui_text(x, y, text_from_real(v, 3))`) is freed when the call returns,
  as a joined one is. `list_free_texts(l)` frees a list and every text in
  it: what `text_split`, `text_lines`, `file_lines` and `dir_list` give.
- `list<T>` and `map<T>` hold `i64`, `f64` or `text`. Declared without a
  value they start empty; `[a, b, c]` makes a list. `l[i]` and `m[key]` read
  and write; `for x in l { }` walks a list (`break` and `continue` work);
  `print` shows the whole collection.
- Struct fields, parameters, results and globals can be of these types. A
  field that is a list, a map or a slice is indexed as a variable is:
  `b.items[i]` reads and `b.items[i] = v` writes, through a variable, a
  global or a `ptr<S>`. A field starts at 0: give it `list_new()` (or
  `map_new()`) before using it. Brackets after any other field are an
  error.

Texts, lists and maps are **handles**: one `i64` that names the object and
is checked on every use. An index out of range, a key that is not there, a
handle used after `text_free` / `list_free` / `map_free`, or a number where a
text belongs: the function fails with a cause and a hint and returns 0, as
everywhere in Kron. Wherever a text is read, a string literal works too.
Every call takes the library's lock, so threads can share them.

| Texts (`std_text.kr`) | |
|---|---|
| `text(x)` `text_new()` `text_free(t)` `text_drop(t)` | make and free (`text_drop`: 0 is nothing) |
| `list_free_texts(l)` | a list of texts and the texts in it |
| `text_add(t, x)` `text_add_int(t, n)` `text_add_real(t, x, decimals)` `text_add_char(t, code)` | add to a text |
| `text_len(x)` `text_at(x, i)` `text_same(a, b)` `text_compare(a, b)` | read |
| `text_find(x, part)` `text_find_after(x, part, i)` `text_count(x, part)` `text_contains` `text_starts` `text_ends` | search |
| `text_part(x, i, n)` `text_upper` `text_lower` `text_trim` `text_replace(x, old, new)` `text_repeat(x, n)` | new texts |
| `text_split(x, sep)` `text_lines(x)` `text_join(list, sep)` `text_sort(list)` | with lists |
| `text_to_int(x)` `text_to_real(x)` `text_is_int` `text_is_real` `text_from_int(n)` `text_from_real(x, d)` | numbers |
| `text_to_int_or(x, otherwise)` `text_to_real_or(x, otherwise)` | a number, or `otherwise`; they never fail |
| `say(x)` `text_print(x)` | output, with and without a line end |
| `text_cstr(x)` `text_view(x)` `text_from_bytes(address, n)` | to and from byte buffers (`text_view` never fails: "" for a freed text) |

| Lists (`std_list.kr`) | Maps (`std_map.kr`) |
|---|---|
| `list_new()` `list_free(l)` | `map_new()` `map_free(m)` |
| `list_add(l, v)` `list_get(l, i)` `list_set(l, i, v)` | `map_set(m, key, v)` `map_get(m, key)` `map_get_or(m, key, other)` |
| `list_len` `list_last` `list_pop` `list_insert(l, i, v)` `list_remove(l, i)` | `map_has` `map_remove` `map_len` `map_clear` |
| `list_find(l, v)` `list_sort(l)` (numbers; a list of texts: `text_sort`) `list_reverse` `list_clear` `list_copy` | `map_keys(m)` `map_values(m)`, in the order the keys came |
| `list_add_real` `list_get_real` `list_set_real` | `map_set_real` `map_get_real`, `map_iset` `map_iget` `map_ihas` `map_iremove` (integer keys) |

---

## 11. Files, time and the system

```
acquire_domain "std_file.kr";
acquire_domain "std_time.kr";
acquire_domain "std_os.kr";
...
file_write_all("notes.txt", "first line\n");
file_append("notes.txt", "second line\n");
var lines: i64 = file_lines("notes.txt");          // a list of texts
say(time_text(time_local(time_now())));            // 2026-10-12 09:41:07
var listing: i64 = os_run_output("dir");           // what a command printed
```

| Files (`std_file.kr`) | |
|---|---|
| `file_read_all(path)` `file_lines(path)` `file_write_all(path, x)` `file_append(path, x)` | whole files |
| `file_open(path, "r" / "w" / "a" / "rw")` `file_close(f)` | files kept open |
| `file_read(f, n)` `file_read_line(f)` `file_write(f, x)` `file_at_end(f)` | from where the last read or write stopped |
| `file_read_at(f, pos, address, n)` `file_write_at(f, pos, address, n)` | bytes at a position, into a `[u8; N]` |
| `file_seek` `file_pos` `file_size` | |
| `file_exists` `file_length` `file_delete` `file_rename(old, new)` | names |
| `file_modified(path)` `file_modified_ms(path)` | when it was last written: seconds (as `time_now()`) or milliseconds since 1970 UTC |
| `dir_exists` `dir_make` `dir_remove` `dir_list(path)` | folders; `dir_list` gives a sorted list of names |

Paths are UTF-8. On Windows std_file and std_os call the system's W
functions (UTF-16), so a name outside the code page (`Canción 🎵.mp3`,
`日本.wav`) opens, lists, renames and runs like any other; the command line
(`arg_get`, `os_args`) arrives as UTF-8 too.

| Time (`std_time.kr`) | |
|---|---|
| `time_now()` `time_ms()` | seconds, milliseconds since 1970 (UTC) |
| `time_clock()` `time_sleep(ms)` | for measuring and waiting |
| `time_local(t)` `time_offset(t)` | the computer's time zone |
| `time_year` `time_month` `time_day` `time_hour` `time_minute` `time_second` `time_weekday` `time_yearday` | parts of a time |
| `time_make(y, mo, d, h, mi, s)` `time_text(t)` `time_date_text(t)` | to seconds and to text |

| The system (`std_os.kr`) | |
|---|---|
| `os_args()` `os_name()` `os_cwd()` `os_chdir(path)` `os_exit(code)` | `os_name()` is `"windows"`, `"linux"`, `"macos"` or `"web"` |
| `env_get(name)` `env_has(name)` | environment variables |
| `os_run(command)` `os_run_output(command)` | run a command (cmd on Windows, sh on Linux): its exit code, or what it printed. The other threads go on meanwhile |
| `os_start(command)` | starts it and comes back at once. It writes where the program writes, and keeps that file or pipe open until it ends |

Pictures (`std_image.kr`): `image_load(path)` reads PNG (every kind) and BMP;
`image_width` `image_height` `image_get(img, x, y)` `image_set` `image_new(w, h)`
`image_save_bmp(img, path)` `image_free`. `std_ui` draws them.

---

## 12. Windows to draw in

`std_window.kr` opens a window and lets the program draw in it, pixel by
pixel, on Windows, on Linux (a desktop, or WSL with WSLg), x86-64 and ARM64
alike, and on a web page, where the window is the page's canvas (section 15):

```
kron_imports
acquire_domain "std_window.kr";
kron_definitions

fn main() {
    window_open(320, 240, "demo");
    while window_show() {
        window_clear(rgb(0, 0, 40));
        window_rect(window_mouse_x(), window_mouse_y(), 8, 8, rgb(255, 200, 0));
        if window_key() == 27 {
            window_close();
        }
        window_sleep(16);
    }
    return 0;
}
```

| Function | Purpose |
|---|---|
| `window_open(w, h, "title")` | 1, or a fail with the reason |
| `window_clear(color)` `window_pixel(x, y, color)` `window_rect(x, y, w, h, color)` | draw; outside the window is ignored |
| `window_show()` | to the screen, input read; 1 while open, 0 once closed |
| `window_key()` | next key, 0 when none: letters and digits by their code, space 32, enter 13, escape 27, backspace 8, tab 9, arrows 37-40, delete 46, home 36, end 35, page up 33, page down 34, F1-F12 112-123 |
| `window_char()` | next character typed, in the keyboard's own layout (dead accents too) |
| `window_mouse_x()` `window_mouse_y()` `window_mouse_down()` | the pointer |
| `window_wheel()` `window_right_down()` `window_right_pressed()` | the wheel and the right button |
| `window_ctrl()` `window_shift()` | modifier keys held, or held when the key `window_key` just gave went down (a quick Ctrl+C fits in one frame) |
| `window_clip_set(address, n)` `window_clip_get()` | the system clipboard, shared with other programs |
| `window_dropped()` `window_dropped_path(i)` | files dropped on the window during the last `window_show` (Windows, Linux X11): how many, and each one's path (UTF-8, valid until the next `window_show`, a path std_file takes) |
| `window_clip(x, y, w, h)` `window_unclip()` | keep drawing inside a rectangle |
| `window_sleep(ms)` `window_close()` `rgb(r, g, b)` | |

Build it with `--window` on Windows so no console opens behind it
(`print` then goes nowhere). `window_demo.kr` is a complete example.

### Programs with text, buttons and boxes: `std_ui.kr`

`std_ui.kr` draws the controls of a modern program on that window: smooth
letters (Inter, with accents and ñ), rounded corners, soft shadows, a light
and a dark theme, and controls that ease into their hover state. Kron draws
them itself, so they look the same on Windows, Linux and ARM64. Every frame
the program says what is on the screen and each control answers what
happened to it:

```
kron_imports
acquire_domain "std_ui.kr";
kron_definitions

fn main() {
    var name: i64 = text_new();
    window_open(420, 240, "Hello");
    while window_show() {
        ui_begin();
        ui_card(20, 20, 380, 200, "Profile");
        ui_edit(40, 70, 340, name, "Your name");
        if ui_button(40, 140, 140, 40, "Save") {
            say(name);
        }
        ui_end();
    }
    return 0;
}
```

| Function | Purpose |
|---|---|
| `ui_begin()` `ui_end()` | around each frame's controls; `ui_begin` paints the background |
| `ui_dark(on)` `ui_accent(color)` | the dark or light theme; the color of buttons and focus |
| `ui_label` `ui_muted` `ui_bold` `ui_title` `(x, y, "text")` | text: normal, secondary, semibold, large |
| `ui_text(x, y, "text", color)` `ui_text_big(x, y, "text", color, 2)` | text in any color |
| `ui_button(x, y, w, h, "text")` | filled with the accent color; 1 in the frame it is clicked |
| `ui_button_alt(...)` `ui_button_color(x, y, w, h, "text", fill, text_color)` | outlined, or any colors |
| `ui_edit(x, y, w, t, "placeholder")` | a box that edits text `t`: caret, arrows, home, end, delete, Ctrl+C/X/V; 1 when enter is pressed in it |
| `ui_area(x, y, w, h, t)` | several lines of text `t`, scrolled with the wheel; 1 when it changed |
| `ui_input(x, y, w, buffer, capacity)` `ui_input_hint(..., "placeholder")` | the same on a byte buffer |
| `ui_list(x, y, w, h, items, selected)` | a list of texts that scrolls (wheel, bar, arrows): the selected index |
| `ui_select(x, y, w, items, selected)` | a dropdown: the chosen index |
| `ui_radio(x, y, "text", value, mine)` `ui_tabs(x, y, "One\|Two", selected)` | one of a group; tabs |
| `ui_menubar()` `ui_menu("File")` `ui_menu_item("Open")` `ui_menu_line()` | a menu bar: `ui_menu` is 1 while open, `ui_menu_item` 1 when chosen |
| `ui_image(x, y, img)` `ui_image_size(x, y, w, h, img)` | pictures from `std_image`, with their alpha |
| `ui_copy(x)` `ui_paste()` | the clipboard as texts |
| `ui_check(x, y, "text", value)` `ui_switch(x, y, "text", value)` | return the new value |
| `ui_slider(x, y, w, value, low, high)` `ui_progress(x, y, w, value, total)` | |
| `ui_card(x, y, w, h, "title")` | a raised panel to group controls |
| `ui_round(x, y, w, h, radius, color)` `ui_circle(cx, cy, radius, color)` | shapes |
| `ui_key(k)` `ui_typed(c)` | a key pressed, or a character typed, this frame |
| `ui_int_text(buffer, n)` `ui_real_text(buffer, v, decimals)` | numbers as text |

Text is UTF-8, as the source is; the letters cover ASCII and Latin-1. Every
control that shows text takes a text from `std_text` or a literal. A control
is known by its position, so two controls must not share x and y. Complete
programs: `notes_demo.kr` (a notes program: menus, a list of files, an
editor), `ui_gallery.kr` (every control), `ui_demo.kr` (a sign-up form) and
`calculator.kr`.

#### Thirteen looks: `std_ui_styles.kr`

The same program with another face, drawn by Kron as well: no HTML, no CSS, the
same pixels in a window and in a web page (`--target=web`).

```
kron_imports
acquire_domain "std_ui_styles.kr";           // std_ui comes with it
...
ui_style(UI_PAPER);
```

`UI_GLASS` `UI_PAPER` `UI_BRUTAL` `UI_SOFT` `UI_TERMINAL` `UI_SWISS` `UI_DESK`
`UI_NEON` `UI_CLAY` `UI_BLUEPRINT` `UI_DECO` `UI_SKETCH` `UI_BLOCKS`, and
`UI_PLAIN` to go back. Each has its letters, its light and its dark colors
(`ui_dark(on)`), and leaves every control where it was. A design of your own
starts from one of them:

```
ui_style(UI_SOFT);
ui_colors(0xF3D9C6, 0xFFF6EE, 0x3A1420);     // behind, the sheets, the letters
ui_accent(0xA3123F);
ui_corners(4);
```

`ui_colors` fails when those letters would not be read on those colors. Behind
the glass there is a scene, `ui_scene(UI_HARBOR)` (or `UI_ORCHARD` `UI_CITY`
`UI_REEF` `UI_POSTER`), or a picture, `ui_scene_image(img)`: keep the words on
cards there.

| Function | Purpose |
|---|---|
| `ui_tag(x, y, "late", 2)` | a word in a box: 0 plain, 1 good, 2 with care, 3 bad; returns its width |
| `ui_number(x, y, "label", "1,204", "note")` | a figure, large |
| `ui_bars(x, y, w, "One\|Two", values)` | a bar for each integer of a list, 28 pixels each; returns the height |
| `ui_curve(x, y, w, h, "Mon\|Tue", values)` | how they went; shows the value under the pointer |
| `ui_ring(x, y, size, value, total)` | a part of a whole |

They add half a megabyte to the program, most of it letters. `ui_styles.kr`
is one shop in all of them, to choose. For a site whose text is searched and
copied, std_web has the same thirteen.

---

## 13. Built-ins

| Built-in | Purpose |
|---|---|
| `print(x)` | print an integer, a real or a string |
| `printc(n)` | print one character by its code |
| `savefile(addr, len, "name")` | write a file |
| `loadfile("name", addr, capacity)` | read a file; returns the bytes read, 0 if it cannot be opened |
| `ticks()` `ticks_per_sec()` | a clock for measuring |
| `arg_count()` `arg_get(i)` | command-line arguments (`arg_get` gives a NUL-terminated string) |
| `target_os()` | 1 Windows, 2 Linux (macOS and the web too: they run the Linux program), 3 krn, 4 bare and uefi |
| `readkey()` `beep(hz, ms)` | console |
| `vec2_load/add/sub/mul/div/store` | two `f64` per instruction |
| `vec4_load(&a[i])` `vec4_store(&a[i], v)` | four `f32` of an `[f32; N]` at once |
| `vec4_add/sub/mul/div` `vec4_fill(x)` `vec4_sum(v)` | four `f32` per instruction; one real into four; four into one |
| `bytes16_load(p)` `bytes16_store(p, v)` `words8_load(p)` `words8_store(p, v)` | sixteen `u8` or eight `i16` at an address, `&a[i]`: that all of them are inside the array is yours to see to |
| `bytes16_add` `sub` `add_sat` `sub_sat` `avg` `min` `max` `eq` `and` `or` `xor` | sixteen unsigned bytes per instruction; `_sat` stops at 0 and 255, `avg` rounds up, `eq` gives 255 or 0 |
| `words8_add` `sub` `add_sat` `sub_sat` `mul` `avg` `min` `max` `eq` `gt` `and` `or` `xor` | eight signed words; `mul` keeps the low half, `avg` takes them unsigned |
| `words8_shl(v, n)` `words8_shr(v, n)` | `n` written out, 0 to 15; to the right the sign is kept |
| `bytes16_fill(x)` `words8_fill(x)` | `x` in every one |
| `bytes16_low(v)` `bytes16_high(v)` `words8_pack(v, w)` | eight of the bytes as words, and back: under 0 is 0, over 255 is 255 |
| `bytes16_mask(v)` `bytes16_sad(v, w)` | an `i64`: the top bit of each byte; the sum of the sixteen differences, each without its sign |

The vector values live in registers and compose by nesting:
`vec4_sum(vec4_mul(vec4_load(&a[0]), vec4_load(&b[0])))` is a dot product of
four.

A string literal is the address of NUL-terminated bytes; `var s: stream =
"text"` also records its length. Escapes: `\n` `\t` `\r` `\0` `\\` `\"`.
Compare strings with `str_equals`, never by address.

---

### Without an operating system

`--bare` writes the assembly of a program that runs with nothing under it, and
`--assemble` turns that into its bytes, which run at any address.
`--target=uefi` writes a `.efi` that the firmware of a PC starts; there, and
when another loader does the same, `main(image, system)` gets what the firmware
passes.

| Function | |
|---|---|
| `cpu_load_idt(address)` `cpu_load_gdt(address)` | from the ten bytes there: limit, base |
| `cpu_set_segments(code, data)` | CS, and DS ES SS FS GS |
| `cpu_load_task(selector)` | the task register |
| `cpu_interrupts(on)` | lets them in or not; 1 when they were let in before |
| `cpu_halt()` | stops until an interrupt |
| `cpu_wait()` | lets them in and stops, with nothing in between: for an idle loop |
| `cpu_read_cr(n)` `cpu_write_cr(n, v)` | CR0, 2, 3, 4 and 8 |
| `cpu_flush_page(address)` | forgets a page's translation |
| `cpu_read_msr(n)` `cpu_write_msr(n, v)` | 64 bits |
| `cpu_id(leaf, sub, address)` | EAX, EBX, ECX, EDX: four `u32` at address |
| `inb inw ind(port)` `outb outw outd(port, v)` | ports of 8, 16 and 32 bits |
| `cpu_count()` | the processor's own counter (rdtsc): fast, and without privileges |
| `cpu_start_code(address, cr3, stack, function)` | writes what another processor starts with, below |
| `image_code()` `image_data()` `image_bss()` `image_end()` | where the program's code, its data and what starts empty begin, and where it ends |

All but the ports, the counter and the image go inside `raw { }`. A function of the program with one of
these names comes first.

```
isr Page vector 14 {
    raw { report(cpu_read_cr(2), isr_error(), peek(isr_frame())); }
}
...
raw { gate(14, &Page); }
```

`&Page` is what goes in the IDT. The handler keeps every register of the
interrupted program (the real ones too when the program uses any), takes the
error code away and returns with `iretq`. `isr_error()` is that code, 0 for the
vectors without one: the vector is the number written in the header.
`isr_frame()` is the address of RIP, CS, RFLAGS, RSP and SS; below it, 8 bytes
apart, are the error code, rax, rcx, rdx, rbx, rbp, rsi, rdi and r8 to r15, and
what is written there is what the program goes on with. `isr_reals()` is the
address of the real registers kept, 512 bytes as `fxsave64` leaves them (xmm0
at 160, 16 bytes each), and what is written there goes back too. A program
that calls it keeps them in every isr, whether it uses reals itself or not.
From `isr_frame()` they are 648 bytes down, and will stay there.

The data begin on a page of their own (a multiple of 4096), so a system can
let the code be run and not written, and the data written and not run. In
assembly the same places are the labels `__code_start`, `__data_start`,
`__bss_start` and `__image_end`, which kasm defines for any program;
`section .data align=N` is what asks for the page.

`--bare=user` is a program without privileges, for a system written in Kron:
it does not touch CR0 or CR4 (the system turns the reals on), the functions
only a system may use are an error in it, and when `main` ends its result goes
to the program's own `fn bare_exit(code: i64)`, which has to be there.

Another processor starts in 16 bits. `cpu_start_code` writes at `address`, a
page under 0xA0000, the code that takes it to 64 bits and calls `function`:

```
raw { cpu_start_code(0x8000, cpu_read_cr(3), stack_end, second); }
// then, through the local APIC: INIT, a wait, and STARTUP with 0x8000 >> 12
```

It gives that processor the CR0, CR4 and EFER of the one that calls, the page
tables `cr3` (under 4 GB, with that page at its own address), a stack, and
three segments of its own: 8 the code, 16 the data. The function loads the
system's GDT and IDT itself. Wait until one has started before writing the
page for the next. A waiting failure and what `print` uses are one for all the
processors. `test_cpus.kr` is an example.

`--assemble --krn` (or `--target=krn`) puts the bytes in a `.krn`
(`KRN_FORMAT.md`). Two lines of the program's file, from the first column, say
its name and what it asks for:

```
// name: Paint
// may: files sound
```

The words are `ports memory interrupts dma files network programs display
timer power sound`. Without a name, it is the domain's. In a `.asm` they are
written `; name: ` and `; may: `.

Arrays are checked and `fail`, `failed` and `print_fail` work; a failure says
its function, file and line, not who called. One nobody took is shown when
`main` or the isr ends. What `print` and `print_fail` write goes to the text
screen at 0xB8000, or to the program's own `fn bare_print(s: i64)`, called with
the address of a text ending in 0. A machine started by UEFI has no text
screen, so there it is needed. `boot Cold { ... }` runs with `Cold();`.

There are no texts, lists, threads or files, nor functions that keep names of
where they were written. `test_bare.kr` is an example.

## 14. Modules

```
kron_imports
acquire_domain "std_math.kr";
acquire_domain "my_module.kr";
```

A module is looked for next to the program first, then as its name is
written (from the folder the compiler runs in), then in the folders of the
search path, in order:

- each `-I folder` (or `-Ifolder`) on the compiler's command line;
- the folders of the `KRON_PATH` environment variable, separated by `;`;
- the folder `kronc.exe` is in (where the standard library lives).

```
kronc.exe game.kr -I C:\libs\kron -I ..\shared
set KRON_PATH=C:\libs\kron;D:\work\common
```

Imports chain: a module brings in what it imports itself, each one once.

### Standard library

| Module | What it has |
|---|---|
| `std_math.kr` | `fsqrt` `fsin` `fcos` `ftan` `fabs` `fmin` `fmax` `fclamp` `ffloor` `fceil` `fround` `fmod` `fpowi` `flerp` `m_pi` ... |
| `std_exp.kr` | `fexp` `fln` `flog2` `flog10` `fpow` `sigmoid` `ftanh` `relu` and their derivatives |
| `std_str.kr` | `str_length` `str_copy` `str_concat` `str_equals` `str_find` `str_split_get` `str_trim` `str_from_int` `str_to_int` ... (31) |
| `std_mem.kr` | `mem_copy` `mem_set` `mem_zero` `mem_compare` `mem_move` ... |
| `std_arena.kr` | arenas and slices |
| `std_chan.kr` | channels between threads |
| `std_net.kr` | TCP: `net_listen` `net_accept` `net_connect` `net_send` `net_recv` `net_close`; UDP: `net_udp_open` `net_udp_open_shared` (a port other sockets use too) `net_udp_send` `net_udp_recv` `net_udp_try_recv` (never waits: -1 when nothing is there) `net_udp_broadcast`; `net_wait`, `net_nonblocking`; on Windows and Linux |
| `std_http.kr` | HTTP and HTTPS requests: `http_get` `http_post` `http_request` `http_download` `http_status` `http_ok` `http_body` `http_header` `http_headers` `http_url` `http_free` `http_encode` `http_set_timeout` `http_set_max_body`; below |
| `std_server.kr` | a web server: `server_run` `server_is` `server_query` `server_form` `server_upload` `server_uploads` `server_max_upload` `server_header` `server_cookie` `server_body` `server_text` `server_html` `server_json` `server_reply` `server_begin` `server_write` `server_redirect` `server_file` `server_stop`; below |
| `std_tls.kr` | `server_tls(cert, key)`: https and HTTP/2 for that server |
| `std_http2.kr` | `server_http2()`: HTTP/2 without TLS too, for a proxy; `server_tls` brings it |
| `std_http3.kr` | `server_http3(cert, key)`: instead of `server_tls`, HTTP/3 too; below |
| `std_http3_client.kr` | asking by HTTP/3: `http3_get` `http3_request` `http3_open` `http3_ask` `http3_close` `http3_trust`; below |
| `std_websocket.kr` | WebSocket, as a client: `ws_open` `ws_open_with` `ws_wait` `ws_data` `ws_send` `ws_send_bytes` `ws_close` `ws_code`; below |
| `std_server_ws.kr` | WebSockets on a server: `ws_accept` `ws_join` `ws_leave` `ws_send_room` `ws_send_room_but` `ws_send_all` `ws_count` `ws_allow_origin`; below |
| `std_deflate.kr` | `deflate(x)` `inflate(x, max)`: raw DEFLATE |
| `std_dns.kr` | `net_connect_to("example.com", 80)` `net_connect_within(host, port, ms)` `net_lookup(host)` `net_lookup_all(host)`: TCP by name, IPv4 and IPv6 |
| `std_ip.kr` | IPv4 and IPv6 addresses as texts: `net_connect_ip("2001:db8::1", 80)` `net_listen_ip` `net_peer(sock)` `net_udp_open_ip` `net_udp_send_ip` `net_from_text` `ip_kind` `ip_clean` |
| `std_server_events.kr` | events to pages that are open: `server_events` `event_send` `event_send_id` `event_join` `event_leave` `event_send_room` `event_send_all` `event_close` `event_open` `event_count`; below |
| `std_http_events.kr` | events from a server: `http_events` `http_events_follow`; below |
| `std_web.kr` | web pages in thirteen styles: `web_page` `web_style` `web_colors` `web_panel` `web_grid` `web_title` `web_button` `web_form` `web_input` `web_table` `web_tabs` `web_dialog` `web_live_text` `web_bars` `web_curve` `web_point` `web_card` `web_end` `web_done` `web_save`, and more; below |
| `std_secure.kr` | TLS for any protocol, client and server: `secure_connect` `secure_start` `secure_trust` `secure_certificate` `secure_accept` `secure_send` `secure_recv` `secure_send_text` `secure_recv_text` `secure_recv_line` `secure_wait` `secure_close`; below |
| `std_gzip.kr` | `gzip` `gunzip` `gzip_is` `crc32`: .gz files and data |
| `std_multipart.kr` | files sent by a page's form: `upload_name` `upload_type` `upload_size` `upload_data` `upload_save` `upload_save_in`; std_server brings it; below |
| `std_http_text.kr` | `http_encode` `http_decode`; std_http and std_server bring it |
| `std_random.kr` | `rnd_seed` `rnd_int` `rnd_uniform` `rnd_normal` ... |
| `std_stats.kr` | mean, variance, median, percentiles, correlation, linear regression |
| `std_vec3.kr` | 3D vectors, rotations, projection |
| `std_ml.kr` | logistic regression with its metrics |
| `std_text.kr` `std_list.kr` `std_map.kr` | texts, lists and maps (section 10) |
| `std_file.kr` `std_time.kr` `std_os.kr` | files and folders, dates and time, the system (section 11) |
| `std_image.kr` | PNG, BMP and JPEG pictures |
| `std_window.kr` | a window to draw in, with keyboard, mouse, wheel and clipboard (on a web page, its canvas) |
| `std_ui.kr` | controls: buttons, text boxes, lists, menus, dropdowns, tabs, pictures |
| `std_ui_styles.kr` | thirteen looks for them, colors of your own, charts: `ui_style` `ui_colors` `ui_corners` `ui_scene` `ui_tag` `ui_number` `ui_bars` `ui_curve` `ui_ring` `ui_contrast` |
| `std_app.kr` | a whole app on a phone (Android, iOS), section 18 |
| `std_gpu.kr` `std_shader.kr` `std_math3d.kr` `std_audio.kr` `std_gamepad.kr` | the graphics card, sound and controllers (section 19) |
| `std_json.kr` | reading JSON |
| `std_debug.kr` | the debugger's side, added by `--debug` (section 20) |

### HTTPS

```
acquire_domain "std_http.kr";

var r: i64 = http_get("https://example.com/data.json");
if failed() {
    print_fail();                        // why there is no answer
} else {
    print(http_status(r));               // 200, 404, ...
    say(http_body(r));
    http_free(r);
}
```

`http_post(url, "application/json", body)` posts; `http_request(method, url,
headers, body)` is any request, headers one a line (`"Authorization: Bearer
x"`); `http_download(url, path)` writes a large file as it arrives. An answer
that says no (404, 500) is an answer, not a failure: a failure is no answer,
and says why (the name not found, nobody there, a certificate that is not
valid, too slow, cut short).

The system encrypts and checks certificates: WinHTTP on Windows, libcurl on
macOS and Linux (there `libcurl.so.4` has to be installed). A bad certificate
is always refused. Each call waits, so a program with a window asks from a
thread. On a web page the browser asks, so another site has to allow the page
(CORS). On a phone TLS is the system's: an Android app needs the INTERNET
permission in its manifest (the template has it).

### A web server

```
kron_program
kron_domain my_site;
kron_imports
acquire_domain "std_server.kr";
kron_definitions

fn app(q: i64) -> i64 {
    if server_is(q, "GET", "/hello") {
        return server_text(q, 200, "hello " + server_query(q, "name"));
    }
    if server_is(q, "POST", "/api/notes") {
        return server_json(q, 201, server_body(q));
    }
    return server_file(q, "public");       // the files of a folder
}

fn main() -> i64 {
    server_run(8080, app);                 // until server_stop()
    return 0;
}
```

`app` is called once for each request, from several threads at once: what it
writes for others is `shared var`, under a lock. It answers once; no answer is
a 404, and a failure is a 500 with the failure printed on the server's side.
`server_file` serves only what is under its folder (no `..`, no names that
start with a dot), parts of a file (a song's position) and "not changed".

`server_run` listens on every interface, `server_run_local` for this computer
only. `server_tls("fullchain.pem", "privkey.pem")` (std_tls), before it, makes
it https, and HTTP/2 for the browsers, which ask for it: the app does not
change. The encryption is the system's: OpenSSL on Linux and macOS (`brew
install openssl@3`), Schannel on Windows, which keeps the key in the user's
key store. To have certificates renewed by themselves, put Caddy or nginx in
front of `server_run_local`. A server without std_tls is one file on Linux,
with no library needed.

`server_http3("fullchain.pem", "privkey.pem")` (std_http3) in its place adds
HTTP/3, on the same port of UDP, which a firewall has to let in. The app does
not change. A browser comes by HTTP/2 first, reads in the answer that there is
HTTP/3 and goes on with it: a lost packet no longer holds up everything else,
and a phone that leaves the wifi keeps its connection. Browsers want a
certificate from an authority everybody knows for that; with another they stay
with HTTP/2. To try one's own, `https_check h3` prints how to open them.

```
acquire_domain "std_http3_client.kr";

var r: i64 = http3_get("https://example.com/");
if failed() { r = http_get("https://example.com/"); }   // no HTTP/3 there
say(http_body(r));
http_free(r);

var c: i64 = http3_open("https://example.com");         // several, one connection
var a: i64 = http3_ask(c, "GET", "/a", "", "");
var b: i64 = http3_ask(c, "POST", "/b", "Content-Type: text/plain", "hello");
http3_close(c);
```

The answers are std_http's (`http_status`, `http_header`...). `http3_trust`
takes a PEM file with an authority of one's own. It is there on Windows, Linux
and macOS, not on phones; on a web page the browser chooses by itself.

### Web pages

std_web writes web pages from Kron, with no HTML or CSS to know, in thirteen
styles, light or dark as the visitor's system is.

```
fn home(q: i64) -> i64 {
    var p: i64 = web_page("My shop");
    web_style(p, WEB_PAPER);
    web_bar(p, "My shop", "/");
        web_bar_link(p, "Today", "/", 1);
        web_bar_link(p, "Orders", "/orders", 0);
    web_end(p);
    web_grid(p, 280);                          // side by side when they fit
        web_panel(p, "Sold this week");
            web_number(p, "Orders", "1,204", "68 more than last week");
            web_meter(p, "Stock left", 30, 80);
        web_end(p);
        web_panel(p, "New order");
            web_form(p, "/new");
                web_input(p, "who", "Customer", "");
                web_choose(p, "size", "Size", "Small|Large", 0);
                web_submit(p, "Add order");
            web_end(p);
        web_end(p);
    web_end(p);
    return server_html(q, 200, web_done(p));
}
```

What holds others (`web_bar` `web_panel` `web_grid` `web_row` `web_form`
`web_table` `web_tab` `web_fold` `web_dialog`) is open until its `web_end(p)`.
`web_done` gives the page and frees it; `web_save(p, "page.html")` writes it to
a file, which opens by itself: a page asks nothing from anywhere else.

The same calls in every style; without `web_style` it is glass:

| Style | |
|---|---|
| `WEB_GLASS` | frosted glass over a scene |
| `WEB_PAPER` | a newspaper: serifs, rules and columns |
| `WEB_BRUTAL` | flat color, thick black lines, hard shadows |
| `WEB_SOFT` | forms pressed out of one soft sheet |
| `WEB_TERMINAL` | a computer that answers in one kind of letter |
| `WEB_SWISS` | one grid, one letter, one red |
| `WEB_DESK` | windows of an office computer of the nineties |
| `WEB_NEON` | tubes of light in the dark |
| `WEB_CLAY` | soft toys of colored clay |
| `WEB_BLUEPRINT` | a technical drawing |
| `WEB_DECO` | a theater of the twenties: gold lines and fans |
| `WEB_SKETCH` | drawn by hand in a notebook, or on a blackboard |
| `WEB_BLOCKS` | blocks of strong color, edge to edge |

web_styles.kr is one shop in all of them, to choose. A design of your own
starts from the nearest one:

```
web_style(p, WEB_SOFT);
web_colors(p, "#f3d9c6", "#fff6ee", "#3a1420");  // behind, the sheets, the letters
web_accent(p, "#a3123f");                         // buttons
web_corners(p, 4);
web_font(p, "Verdana, sans-serif");
web_font_titles(p, "Georgia, serif");
```

`web_colors` fails when those letters would not be read on those colors.
`web_wide(p, 1400)` and `web_dense(p, 1)` are for tools with much to show, and
`web_css` for whatever is missing.

Besides panels, forms and tables: `web_cover` `web_split` `web_slides`
`web_gallery` `web_card` `web_plan` `web_steps` `web_moments` `web_quote`
`web_person` `web_said` `web_stars` `web_pages` `web_search` `web_empty`
`web_toast` `web_menu` `web_foot`, and `web_rail` in place of the bar, down the
side. The first lines of std_web.kr have them all. Charts take their points
until `web_end`:

```
web_curve(p, "Records each week");       // or web_bars
    web_point(p, "Oct 12", 41);
    web_point(p, "Oct 19", 38);
web_end(p);
web_ring(p, "of the order is paid", 64, 100);
```

Five scenes: `WEB_HARBOR` `WEB_ORCHARD` `WEB_CITY` `WEB_REEF` `WEB_POSTER`, or a
picture of yours with `web_photo(p, url)`, behind any style (keep the words in
panels there); three glasses: `WEB_FROSTED`
`WEB_CLEAR` `WEB_HAMMERED`; and `web_accent(p, "#ff7a45")` for the color of the
buttons, whose letters turn black or white as is read best.

Texts are shown as they are written: what a visitor typed cannot become part of
the page. Only `web_html`, `web_css` and `web_script` go in as they are.

With std_server_events, `web_live(p, "/news")` and `web_live_text(p, "price",
"12.50")` make a text that changes in every open page when the server sends
`event_send_room("news", "price", "12.75")`. The whole of it, in one file:
web_harbor.kr.

### TLS for any protocol

std_secure is std_net with nobody able to read what goes by or change it: mail,
databases, brokers, your own protocol.

```
var c: i64 = secure_connect("imap.example.com", 993);
if failed() { print_fail(); return 1; }
say(secure_recv_line(c));
secure_send_text(c, "a1 LOGOUT\r\n");
secure_close(c);
```

A server takes its certificate once, and each client in a thread of its own:

```
shared var id: i64;

fn serve(sock: i64) -> i64 {
    var c: i64 = secure_accept(sock, id);
    if failed() { return 0; }                    // it spoke no TLS
    secure_send_text(c, "you said " + secure_recv_line(c) + "\n");
    return secure_close(c);
}

fn main() -> i64 {
    id = secure_certificate("server.crt", "server.key");
    if failed() { print_fail(); return 1; }
    var server: i64 = net_listen(7000);
    while 1 { thread_start(serve, net_accept(server)); }
    return 0;
}
```

`secure_start(sock, name)` begins TLS on a socket that is connected already:
after a STARTTLS, or when the certificate has another name than the address.

The certificate is always checked: its dates, its name, and that somebody the
system trusts signed it. There is no switch to skip that. For a server of your
own no authority is needed: make a certificate and tell the clients to trust
it with `secure_trust("server.crt")`. With OpenSSL (Git for Windows has it, in
`C:\Program Files\Git\usr\bin\openssl.exe`), all in one line:

```
openssl req -x509 -newkey rsa:2048 -nodes -keyout server.key -out server.crt -days 3650 -subj "/CN=my-server" -addext "subjectAltName=DNS:my-server,DNS:localhost"
```

The clients get server.crt; server.key stays on the server. A name in the
certificate works better than an address: `secure_start(net_connect(10, 0, 0,
5, 7000), "my-server")`.

One thread may read while another writes. After the end, `secure_whole(c)`
tells an end that the other side said from a connection that was cut. On phones
only `secure_connect` works, with the system's certificates; a web page has no
sockets.

### Compressed answers

Text, JSON, scripts and wasm of 1 KB or more go compressed (gzip) to browsers
and programs that take it, over HTTP/1.1 and HTTP/2; the app changes nothing. A
file is compressed once and kept in memory while it does not change. An answer
in parts is compressed too, and each part still arrives when it is written.
Events and images are not. `server_compress(0)` turns it off, another number is
the least length.

`server_plain(q)`, before the answer, leaves one as it is. Use it for a page
that has a secret in it (a token of the session) next to something the visitor
wrote: somebody who sees only how long the answers are could guess the secret.

As a client, std_http asks for compressed answers and gives them as they were.
`gzip(x)` and `gunzip(x, max)` (std_gzip) are for files and anything else.

### Answers in parts, and events

An answer that takes long to make, or is long, goes out as it is made:

```
server_begin(q, 200, "text/plain; charset=utf-8");
while there_is_more() {
    if server_write(q, next_part()) == 0 { break; }     // nobody reads any more
}
return 1;                                               // app returns: it ends
```

`server_write` waits for a reader that is slow. If `app` fails in the middle,
the reader is told that the answer was cut. The server goes on answering
others meanwhile, over the same connection too.

Events are for telling an open page what happens, for as long as it is open
(std_server_events):

```
if server_is(q, "GET", "/news") {
    var e: i64 = server_events(q);
    event_join(e, "news");
    return 1;                                           // it stays open
}
...
event_send_room("news", "price", "12.50");              // from any thread
```

and in the page:

```
const news = new EventSource("/news");
news.addEventListener("price", (m) => show(m.data));
```

A page that is open takes no thread of the server: thousands may be. The
browser asks again by itself when the connection is lost, and says the last id
it got (`event_send_id`; `server_header(q, "last-event-id")`). Over HTTP/1.1 a
browser opens at most 6 to one site; with `server_tls` it speaks HTTP/2 and
there is no such limit.

As a client, `http_stream("GET", url, "", "", on, tag)` calls `on(tag, x)` with
each piece of an answer as it arrives, and `http_events("POST", url, headers,
body, on, tag)` (std_http_events) calls `on(tag, name, data, id)` with each
event, which is how language models and many services answer.
`http_events_follow` asks again when the connection is lost. On a web page they
come one by one when its memory is shared (threads), else at the end.

### Files sent from a page

```
fn app(q: i64) -> i64 {
    if server_is(q, "GET", "/") {
        return server_html(q, 200, "<form method=post action=/send enctype=multipart/form-data><input name=title><input type=file name=photo><button>Send</button></form>");
    }
    if server_is(q, "POST", "/send") {
        var u: i64 = server_upload(q, "photo");       // 0: none was chosen
        if u == 0 { return server_text(q, 400, "choose a file"); }
        var where: text = upload_save_in(u, "photos");
        if failed() { return server_text(q, 500, "it could not be kept"); }
        return server_text(q, 200, server_form(q, "title") + " is in " + where);
    }
    return 0;
}

fn main() -> i64 {
    server_max_upload(1073741824, "incoming");        // forms of up to 1 GB
    server_run(8080, app);
    return 0;
}
```

The other fields come by `server_form`, as in any form. Of a file u:
`upload_name` `upload_type` `upload_size` `upload_field`, `upload_data` (all of
it, a text), `upload_save(u, path)` (over what was there) and
`upload_save_in(u, folder)` (never over: "cat.png", then "cat (2).png").
`server_uploads(q)` is a list of all of them, for `<input type=file multiple>`.

Without `server_max_upload` a form is held in memory and is at most
`server_max_body` long, 10 MB. With it a longer one is read as it comes, and
its large files are written to that folder, not kept in memory; saving one only
renames it when both folders are on one disk. What was not saved is deleted
when `app` has answered. A body that is no form with files keeps the limit of
`server_max_body`.

`upload_name` is safe to use in a path: no folders, no characters or names that
Windows refuses, no dot at the start. `upload_type` is what the browser says: a
file called photo.png may be anything. Do not save into the folder that
`server_file` serves unless everybody may see what others send. A form is
received before `app` is asked, whoever sends it: keep `server_max_upload` as
small as the largest file you want.

### IPv6

There is nothing to do for it: `net_listen` and `server_run` answer on both
kinds of address, and everything that takes a name (`net_connect_to`,
`std_http`, `std_websocket`) tries both, the second kind a quarter of a second
after the first, so that a network whose IPv6 goes nowhere does not make the
program wait. An address goes inside a URL between brackets:
`http://[2001:db8::1]:8080/`. `server_ip(q)` is who asks, `net_peer(sock)` who
is at the other end of a socket. The functions of `std_net` that take four
numbers are IPv4's; `std_ip` has those that take a text of either kind.

### WebSockets

A connection that stays open, on which both sides send messages when they
want: a chat, a game, a page that shows what changes. On the server, a request
becomes one with `ws_accept`:

```
kron_program
kron_domain my_chat;
kron_imports
acquire_domain "std_server_ws.kr";
kron_definitions

fn chat(w: i64, kind: i64, x: text) -> i64 {
    if kind == WS_OPEN { ws_join(w, "hall"); }
    if kind == WS_TEXT { ws_send_room("hall", x); }
    return 0;                              // WS_CLOSED comes last
}

fn app(q: i64) -> i64 {
    if server_is(q, "GET", "/chat") { return ws_accept(q, chat); }
    return server_file(q, "public");
}

fn main() -> i64 {
    server_run(8080, app);
    return 0;
}
```

And a program that connects to it:

```
kron_program
kron_domain my_client;
kron_imports
acquire_domain "std_websocket.kr";
kron_definitions

fn main() -> i64 {
    var w: i64 = ws_open("ws://localhost:8080/chat");
    if failed() { print_fail(); return 1; }
    ws_send(w, "hello");
    while ws_wait(w, -1) != WS_CLOSED {    // 0 only looks, for a game's frame
        say(ws_data(w));
    }
    print(ws_code(w));
    ws_close(w);
    return 0;
}
```

`x` in the handler is freed when it returns; keep a copy with `text(x)`. The
messages of one socket come in order; those of different sockets at the same
time in several threads. Any thread may `ws_send` to any socket: 0 says that
it is closed already, which is no failure. `ws_set_tag(w, n)` keeps a number
with a socket (who it is). Who may connect is decided before `ws_accept`, by a
cookie or a field of the address; pages of other addresses are refused unless
`ws_allow_origin` names them.

Pings, pieces and compression (permessage-deflate) are the library's. A peer
that went away without a word is noticed within a minute (`ws_set_ping`).
`wss://` works from Windows, Linux, macOS and phones, with the certificate
checked; on a server it is `server_tls`'s, or the proxy's. On a web page
`std_websocket` is the browser's own, and the page has to be served as
`kron_serve` does. These are WebSockets over HTTP/1.1, which every browser and
server speaks, next to the HTTP/2 of the same server; not those inside an
HTTP/2 or HTTP/3 connection.

---

## 15. The web

`--target=web` turns the program into WebAssembly. Three files come out:

| File | |
|---|---|
| `program.wasm` | the program |
| `program.html` | the page that runs it: its output, and a canvas for `std_window` and `std_ui` |
| `kron_web.js` | what the page uses to run it: files, time, memory, threads, the window |

A browser opens them only from a web server, not from the disk.
`web/kron_serve.kr` is one, written in Kron:

```
kronc.exe web\kron_serve.kr -o kron_serve.exe
kronc.exe calculator.kr --target=web
kron_serve.exe                              then open http://localhost:8000/calculator.html
```

It serves the folder it runs in, to this computer only, and sends the two
headers that let a page share memory between threads
(`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`). Any other
server works too: when it does not send them, `kron_web.js` adds them itself
with a service worker and reloads the page once.

What a program has on the web:

- **Everything that does not need the operating system**: texts, lists,
  maps, arenas, failures and their traces, reals, `vec4`.
- **Threads**: each one is a web worker running the same program over the
  same memory; locks, channels and `thread_wait` work as on Linux.
- **Windows**: `std_window` draws on the page's canvas, with the keyboard,
  the mouse, the wheel and the clipboard; `std_ui` programs look as they do
  on Windows and Linux.
- **Files**: folders and files in memory, empty when the page opens, gone
  when it closes; each thread has its own open files.
- **Time**: the clock, `time_sleep` and `window_sleep`.

Not there: running other programs (`os_run`), sockets (`std_net`; `std_http` and
`std_websocket` do work, through the browser) and command-line arguments (`arg_count()` is 1). A program runs about one and a
half to three times slower than as native code. 3D (`std_gpu`) draws with
WebGPU (Chrome, Edge; Firefox and Safari as they enable it), sound plays
after the first click or key (browsers ask for that), gamepads and the
captured mouse work as on a computer.

Programs that only print run in Node.js too, with files on the real disk:

```
node kron_web.js program.wasm
```

which is how `WEBTESTS.bat` tests the whole suite. After changing
`web/kron_web.js`, `web/make_host.kr` turns it into `include/web_host.inc`,
which the compiler carries inside itself; then build the compiler again.

---

## 16. macOS

`--target=macos` builds a program for macOS on Apple silicon (M1 and later),
signed the way a linker signs what it builds, so it runs on the Mac it is
copied to:

```
kronc.exe program.kr --target=macos -o program
```

On the Mac:

```
chmod +x program
./program
```

A file that arrived through a browser or AirDrop carries the quarantine
mark, and macOS asks before running it: `xattr -d com.apple.quarantine
program` removes it.

The program is the Linux ARM64 one with a different layer underneath: files,
folders, time, memory, threads, the network and running other programs all
work. Windows (`std_window`, `std_ui`) do not yet: `window_open` fails and
says so. `std_gpu` draws with Metal without a window (pictures, tests). The same program built with `--target=web` opens its window in a
browser on the Mac.

---

## 17. Values, generics and module names

### Struct values

A struct is a value: assigning it, passing it and returning it copies it
whole, nested structs included. A struct declared without a value starts
with every field at 0, and so does every local declared without one.

```
struct Vec3 { x: f32; y: f32; z: f32; }

fn mid(a: Vec3, b: Vec3) -> Vec3 {
    return Vec3 { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
}

var p: Vec3 = mid(a, b);        // a copy: changing p leaves a and b alone
var q: ptr<Vec3> = &p;
q.x = 2.0;                       // through a pointer: p.x is 2
```

`list<S>` holds structs by value: `l[i]` is a copy, `l[i] = s` stores one,
`for s in l` gives each, and `list_add`, `list_insert`, `list_remove`,
`list_pop`, `list_last`, `list_reverse` work on them as on numbers. A field that is a
`list<S>` works the same: `list_len(k.items)`, `return k.items[i]`, with `k` a
struct, a `ptr<K>` or one inside another. `for` takes a variable:
`var l: list<S> = k.items;` first.

### Generics

A function or a struct can take types as parameters. The types are written
where it is used, and the compiler makes a copy for each set of them:

```
struct Pair<A, B> { first: A; second: B; }

fn biggest<T>(a: T, b: T) -> T {
    if a > b { return a; }
    return b;
}

print(biggest<i64>(3, 9));                    // 9
print(biggest<f64>(2.5, 1.5));                // 2.500000
var p: Pair<i64, f64> = Pair<i64, f64> { first: 7, second: 0.5 };
```

### Module names

Globals are not so: two modules declaring a global of the same name (or one
file declaring it twice) is an error at the second declaration, which names
both modules; give each module's globals a prefix of its own.

Two modules may define functions of the same name. Inside each module its
own one is meant; elsewhere the name is written with its module,
`module.name` (the file's name without `.kr`), or with a shorter name given
on import:

```
acquire_domain "mod_sq.kr" as sq;
acquire_domain "mod_tri.kr";

print(sq.area(4));
print(mod_tri.area(4));
```

A name defined in only one module needs nothing. Using a name two modules
define, without saying which, is a compile error that lists them.

---

## 18. Calling C, and being called from it

### extern: the system's libraries

```
extern "libm.so.6", "libm.dylib", "msvcrt.dll" {
    fn cos(x: f64) -> f64;
    fn printf(format: str, ...) -> i32;
}

raw {
    print(cos(0.0));
    printf("%d %s\n", 7, "seven");
}
```

The strings name the library on each system; the first that loads is used,
and each function is looked up the first time it is called. The calls go
inside `raw { }`: what they run is C, outside what Kron checks. Reals go as
reals, integers as integers, texts and pointers as addresses, and `...`
takes any number more. A function no library has makes the call fail with
a hint, instead of stopping the program.

### Libraries: `--lib`

```
kronc.exe engine.kr --lib                         engine.dll
kronc.exe engine.kr --lib --target=linux          libengine.so
kronc.exe engine.kr --lib --target=macos          libengine.dylib
```

Functions marked `export` are what C (or C#, Python, Swift, Kotlin...) can
call; they take and return numbers, reals and addresses in the system's C
convention:

```
fn export engine_step(dt: f64) -> i64 { ... }
```

The library's globals get their first values the first time any export is
called, and an optional `fn lib_init()` runs then.

### Callbacks

`c_fn(f)` is the address C calls to reach the export `f` (a comparison for
`qsort`, a window procedure); `c_call(address, args...)` calls a C function
by its address. Both only inside `raw { }`.

### Phones

`--target=android` (a `.so` for an app) and `--target=ios` (a `.dylib` for
an app) build libraries; `templates/` has the Android and iOS projects
around them, a whole app in Kron (`templates/app.kr`, with `std_app.kr`),
and a React Native module. `templates/README.md` says how to build each.

---

## 19. The graphics card, sound and controllers

```
window_open(1280, 720, "demo");
gpu_open(1280, 720);
var prog: i64 = gpu_shader(source);         // KSL, below
var cube: i64 = gpu_cube();
var tex: i64 = gpu_texture(image_load("crate.png"));
while window_show() {
    gpu_begin(color4(20, 24, 32, 255));
    gpu_set_mat4(prog, "mvp", mvp);
    gpu_draw(prog, cube, tex);
    gpu_end();                               // the frame is in the window
}
```

The same program draws with Vulkan on Windows, Linux and Android, Metal on
macOS and iOS, and WebGPU in a browser. Without a window it draws all the
same, for `gpu_pixel(x, y)` and `gpu_save_bmp(path)`. Blending (alpha) is
on unless `gpu_blend(0)` turns it off for the shaders made after;
`gpu_blend(2)` adds what a shader draws to what is there (lights summed
pass after pass into one target, hdr ones too). `gpu_depth` and `gpu_cull`
work the same way.

| Module | What it has |
|---|---|
| `std_xr.kr` | a headset through OpenXR: `xr_open` `xr_start` `xr_frame` `xr_should_draw` `xr_eye_begin` `xr_eye_end` `xr_eye_view` `xr_eye_proj` `xr_frame_end` `xr_head` `xr_hand_pose` `xr_trigger` `xr_button` `xr_vibrate` `xr_close` |
| `std_gpu.kr` | `gpu_open` `gpu_open_compute` `gpu_shader` `gpu_mesh` `gpu_mesh_lists` `gpu_cube` `gpu_plane` `gpu_sphere` `gpu_texture` `gpu_begin` `gpu_set_mat4/vec4/vec3/vec2/float` `gpu_draw` `gpu_draw_textures` `gpu_end` `gpu_pixel` `gpu_save_bmp` `gpu_close`; instances: `gpu_instances` `gpu_instance_put` `gpu_instance_list` `gpu_instance_get` `gpu_instances_free` `gpu_draw_instanced`; render targets: `gpu_target` `gpu_target_texture` `gpu_target_depth` `gpu_begin_target` `gpu_end_target`; G-buffers and light above 1: `gpu_target_ex` `gpu_target_texture_at` `gpu_hdr`; compute: `gpu_compute` `gpu_run` `gpu_run_textures` `gpu_set_buffer` `gpu_set_texture` `gpu_run_bound` `gpu_dispatch` `gpu_batch_begin` `gpu_batch_end`; buffers in the card's memory: `gpu_buffer` `gpu_buffer_write(_at)` `gpu_buffer_read(_at)` `gpu_buffer_write_slice` `gpu_buffer_read_slice` `gpu_buffer_write_half` `gpu_buffer_read_half` `gpu_buffer_copy` `gpu_buffer_free` `gpu_max_buffer_bytes` `gpu_memory_bytes` `gpu_memory_total`; drawn from what the card wrote: `gpu_draw_indirect` `gpu_draw_indirect_textures` `gpu_instance_put_uint` `gpu_instance_get_uint` `gpu_set_uint`; lines: `gpu_wire` `gpu_wire_mesh` `gpu_wire_mesh_lists` `gpu_line_mesh`; eight textures: `gpu_more_textures`; edited and streamed: `gpu_mesh_update` `gpu_mesh_update_list` `gpu_texture_update` `gpu_mesh_free` `gpu_texture_free` |
| `std_shader.kr` | KSL, the shader language, translated to SPIR-V, MSL and WGSL |
| `std_math3d.kr` | `Vec2` `Vec3` `Vec4` `Quat` `Mat4` and their functions: `m4_perspective` `m4_look_at` `m4_trs` `q_slerp` ... |
| `std_image.kr` | PNG, BMP and baseline JPEG; `image_from_bytes` |
| `std_audio.kr` | `audio_open` `audio_load_wav` `audio_tone` `audio_play` `audio_stop` `audio_set_volume` `audio_set_pan` `audio_update`; buses (submixes) with their own effects: `audio_bus_new` `audio_set_bus` `audio_bus_volume` `audio_bus_lowpass` `audio_bus_echo` `audio_reverb`; `audio_seek` `audio_position`; `audio_hrtf(1)`: voices placed in space heard as through a head |
| `std_vorbis.kr` | Ogg Vorbis: `audio_load_ogg`, `audio_stream_ogg` (four streams at once, each with `audio_seek`) |
| `std_mp3.kr` | MP3 (MPEG-1, 2 and 2.5 Layer III): `mp3_open` `mp3_next` `mp3_sample` `audio_load_mp3` `audio_stream_mp3`, gapless |
| `std_opus.kr` | Opus, all of it (SILK, CELT, hybrid; 2.5 to 120 ms; lost packets concealed): Ogg Opus files `opus_open` `opus_next` `opus_sample` `opus_to_stereo` `audio_load_opus` `audio_stream_opus` (with `audio_seek`); raw packets of a voice chat or a network, a decoder per speaker: `opus_decoder` `opus_decode` `opus_decoded` `opus_final_range` `opus_decoder_free` |
| `std_video.kr` | MPEG-1 films with MP2 sound (`.mpg`): `video_open` `video_next` `video_frame_at` `video_seek` `video_image` `video_sound` |
| `std_gamepad.kr` | `gamepad_poll` `gamepad_connected` `gamepad_button` `gamepad_pressed` `gamepad_axis`, Xbox layout |
| `std_json.kr` | `json_parse` and the functions that read what it gives |
| `std_window.kr` | also: `window_key_down(k)` (a key held now), `window_mouse_capture(1)` with `window_mouse_dx/dy`; fingers: `window_touches` `window_touch_id/x/y` `window_touch_began` `window_touches_ended` (Windows 8+, the web, Android, iOS) |

Instances, render targets and compute shaders work on all three systems:
Vulkan, Metal and WebGPU. On the web the card keeps what a compute shader
writes: `gpu_instance_get` reads it back on Vulkan and Metal only.

### KSL: shaders in Kron's style

```
uniform { mvp: mat4; model: mat4; light: vec3; }
texture albedo;
in pos: vec3;
in normal: vec3;
in uv: vec2;
var vn: vec3;
var vuv: vec2;
vertex {
    vn = (model * vec4(normal, 0.0)).xyz;
    vuv = uv;
    position = mvp * vec4(pos, 1.0);
}
fragment {
    let d = max(dot(normalize(vn), light), 0.0);
    color = vec4(sample(albedo, vuv).rgb * (0.25 + 0.75 * d), 1.0);
}
```

Types `float vec2 vec3 vec4 mat4 bool uint`; `let`, `var`, `if`, `for i in 0..4`,
`discard`; the usual functions (`normalize dot cross mix clamp pow sin`...).
A mesh's corners are floats in the order of the `in` lines: position, normal
and uv make eight a corner, which is what `gpu_cube` and `gpu_sphere` give;
`gpu_mesh_lists(vertices, 8, indices)` makes one from a `list<f64>` and a
`list<i64>`. `shader_error()` says what is wrong in a shader and on
which line.

`instance offset: vec4;` after the `in` lines is read once an instance,
from the buffer `gpu_draw_instanced` is given. A compute shader works on
those buffers instead of drawing, one run an item, many at a time:

```
buffer pos: vec4;
buffer vel: vec4;
uniform { dt: float; }
compute {
    vel[index] += vec4(0.0, -9.8, 0.0, 0.0) * dt;
    pos[index] = pos[index] + vel[index] * dt;
}
```

`gpu_run(cs, count, pos, vel, 0, 0)` runs it for `count` items (`index`
goes from 0 to `count - 1`; `count` is there to read too); the same `pos`
buffer is then drawn as instances, without coming back to the program.
An index past a buffer's last item reads and writes the last one: a shader
never reaches memory outside its buffers.

### What a renderer is built from

Deferred lighting, light that bounces, geometry culled on the card: an
engine writes these in Kron on a few pieces of the standard library.

**Several colours, and light above 1.** `gpu_target_ex(w, h, colors, hdr)`
is a target of 1 to 4 colours, of 8 bits a channel (`hdr` 0) or 16-bit
floats (`hdr` 1, which keep 2.5 and -1.0 as they are), and a depth. Its
shader writes `color`, `color1`, `color2`, `color3`; the shaders made after
`gpu_hdr(1)` draw into hdr targets. A draw is refused when the shader's
colours or format are not the pass's (the frame takes one colour of 8 bits).
`gpu_target_texture_at(t, k)` is colour `k` as a texture.

```
gpu_hdr(1);
var fill: i64 = gpu_shader(gbuffer_source);     // color = albedo, color1 = normal, ...
gpu_hdr(0);
var gbuf: i64 = gpu_target_ex(1280, 720, 3, 1);
gpu_begin_target(gbuf, color4(0, 0, 0, 0));
gpu_draw(fill, mesh, tex);                       // every mesh of the scene
gpu_end_target();
gpu_begin(color4(0, 0, 0, 255));                 // the light, once a pixel
gpu_draw_textures(light, screen, gpu_target_texture_at(gbuf, 0),
                  gpu_target_texture_at(gbuf, 1), gpu_target_depth(gbuf), 0);
gpu_end();
```

**Reading textures anywhere.** `load(t, xy)` reads the texel at pixel `xy`
as it is, without filtering (a G-buffer, a depth); `sample_level(t, uv,
level)` samples one mip level. Both work in the vertex part, the fragment
part and compute shaders (`sample` picks its level from the pixels around,
and is for the fragment part only). A compute shader declares its textures
like any shader, and `gpu_run_textures(cs, count, b0, b1, b2, b3, t0, t1,
t2, t3)` gives them.

**uints, atomics, indirect draws.** KSL has `uint` (`5u`, `uint(x)`,
`float(u)`, `+ - * / %`, `& | ^ << >>`, comparisons, `min`, `max`) for
uniforms, buffers and values. In a compute shader, `atomic_add(b[i], v)`,
`atomic_min` and `atomic_max` change an item of a uint buffer that many
runs share, and give what it held before:

```
buffer src: uint;              // the mesh's indices
buffer dst: uint;              // the triangles kept
buffer args: uint;             // index count, instance count, first index, 0, 0
uniform { keep: uint; }
compute {
    let t = uint(index);       // a triangle
    if ((keep >> (t / 2u)) & 1u) == 1u {
        let at = atomic_add(args[0u], 3u);
        dst[at] = src[t * 3u];
        dst[at + 1u] = src[t * 3u + 1u];
        dst[at + 2u] = src[t * 3u + 2u];
    }
}
```

`gpu_draw_indirect(prog, mesh, tex, ib, dst, args)` (or
`gpu_draw_indirect_textures(prog, mesh, t0, t1, t2, t3, ib, dst, args)`,
with four textures) then draws the mesh's
corners by the indices in `dst`, as many as `args` says, without the
program reading either: the card decides what is drawn. `ib` is the
instance buffer when the shader has instance inputs (0 when not), and `dst`
0 takes the mesh's own indices. `gpu_instance_put_uint` writes a buffer's
uints (a counter set to 0 before a run), `gpu_instance_get_uint` reads them
back on Vulkan and Metal, `gpu_set_uint` sets a uint uniform.

### Lines, more textures, things that change

**Lines.** The shaders made after `gpu_wire(1)` draw lines a pixel wide
instead of triangles. `gpu_wire_mesh(vertices, nverts, fpv, indices,
nindices)` takes what `gpu_mesh` takes and gives the mesh of its edges (a
wireframe view); `gpu_line_mesh` takes two indices a line (a grid, a
gizmo). A mesh of lines is drawn by a shader of lines, and one of triangles
by one of triangles; the other way round is refused.

**Eight textures.** A shader may declare up to eight (four in a compute
shader). The draw functions give the first four; `gpu_more_textures(t4, t5,
t6, t7)` gives the others, for every draw after it until it is called
again.

**Edited in place.** `gpu_mesh_update(mesh, vertices, nverts)` writes new
corners over a mesh's own (as many as it was made with at most; its indices
stay), and `gpu_texture_update(tex, img)` new pixels over a texture's, of
the same size, with its mip levels made again: a model being shaped, a
picture being painted on. Both outside a frame.

**Given back.** `gpu_mesh_free(mesh)` and `gpu_texture_free(tex)` return
their memory to the card, for a world that loads and drops its geometry as
the camera moves; `gpu_instances_free` does it for buffers. The number is
no use after: drawing a freed mesh or texture is refused. A target's
textures are the target's and are not freed.

### Training on the card: workgroups, batches, big buffers

What a neural network's training needs from the card: matrix products in
tiles, buffers of gigabytes in the card's own memory, many steps handed
over at once.

**Workgroups.** `compute(16, 16) { }` makes the shader's workgroup 16 x 16
runs (x, y, z; 256 at most; 64 x 1 x 1 when not said). The runs of a
workgroup share its `workgroup var tile: [float; 256];` arrays (floats,
vec2s, vec4s or uints; 16384 bytes in all) and wait for each other at
`barrier();`, which is never inside an `if`. Each run has uints: `item`
(its number, 0 to `item_count - 1`, exact past 16 million, which the float
`index` is not), `gid_x/y/z` (its place in the whole grid), `lid_x/y/z`
(in its workgroup), `group_x/y/z` (its workgroup's) and `lindex` (its
number inside the workgroup). An index past a workgroup array's end is
taken as its last item, as with buffers.

```
buffer a: float;
buffer b: float;
buffer c: float;
uniform { n: uint; }
workgroup var ta: [float; 256];
workgroup var tb: [float; 256];
compute(16, 16) {
    var acc: float = 0.0;
    for t in 0..(n / 16u) {
        ta[lid_y * 16u + lid_x] = a[gid_y * n + t * 16u + lid_x];
        tb[lid_y * 16u + lid_x] = b[(t * 16u + lid_y) * n + gid_x];
        barrier();
        for k in 0..16 {
            acc += ta[lid_y * 16u + uint(k)] * tb[uint(k) * 16u + lid_x];
        }
        barrier();
    }
    if gid_y < n && gid_x < n {
        c[gid_y * n + gid_x] = acc;
    }
}
```

`for t in 0..(n / 16u)` is a real loop: a bound that is not a plain number
(a uniform, a uint, `0u..n`) makes the counter a uint, counting while the
shader runs. `for k in 0..16` (numbers) is repeated as before. A shader
with a barrier does not leave out the runs past `item_count` by itself:
every run of a workgroup has to reach the barrier, so it checks where it
writes.

**Running it.** `gpu_set_buffer(cs, k, ib)` gives buffer `k` (0 to 15: a
compute shader has up to 16) and `gpu_set_texture(cs, k, tex)` texture `k`;
they stay for the runs after. `gpu_run_bound(cs, count)` runs `count` items
(up to 4294967295) on them; `gpu_dispatch(cs, gx, gy, gz)` runs a grid of
gx x gy x gz workgroups (the product above: `gpu_dispatch(mm, n / 16, n /
16, 1)`). `gpu_run(cs, count, b0, b1, b2, b3)` is as before, and sets
buffers 0 to 3.

**Batches.** Between `gpu_batch_begin()` and `gpu_batch_end()` the runs,
dispatches and `gpu_buffer_copy` calls are recorded, and handed to the card
in one submit and one wait at the end (1024 dispatches at most). Each
dispatch keeps the uniforms it had when it was asked for, so a loop can set
`gpu_set_float(step, "lr", rate)` before each; each sees what the ones
before it wrote. Buffers are not read or written by the program inside a
batch: that is refused.

**Buffers in the card's memory.** `gpu_buffer(max, floats_per_item)` makes
a buffer in the card's own memory (device-local on Vulkan; shared on Apple
chips), up to 2^30 floats (4 GB): a buffer for `gpu_run` like an instance
buffer, never mapped. The program moves it in blocks:
`gpu_buffer_write(ib, &w[0], n)` and `gpu_buffer_read(ib, &w[0], n)` take n
floats of an `[f32]` (or `[u32]`) array, `_at(ib, first, ...)` from float
`first` of the buffer, and `gpu_buffer_write_slice(ib, first, s, from, n)` /
`gpu_buffer_read_slice` a run of a `slice<f32>`. `gpu_buffer_copy(dst,
dfirst, src, sfirst, n)` copies between any two buffers on the card. These
block functions work on instance buffers too. `gpu_max_buffer_bytes()` is
how much of one buffer one shader can see on this card (Vulkan); a run
given a larger one is refused with the size.

**Halves.** `buffer w: half;` (or `half4`) is a buffer of 16-bit floats: the
shader reads `w[i]` as a float (a vec4 for half4) and writes a float into
it, rounded. Where the card keeps 16-bit floats in buffers (Vulkan's 16-bit
storage, turned on when the card has it; Metal's `half` always) they are
that; elsewhere (WebGPU, older cards) two go in each uint, and a write of
one leaves its neighbour alone. Either way the buffer is made with
`gpu_buffer(words, 1)` (two halves a word, so 1000 halves take 500) and
filled with `gpu_buffer_write_half`; `gpu_half_native()` says which way
this card does it. `pack_half2(v)` and `unpack_half2(u)` keep two 16-bit
floats in a uint by hand: half the memory and half the traffic of floats,
on every card, no extension needed. `gpu_buffer_write_half(ib, first, &w[0],
n)` and `gpu_buffer_read_half` move n reals of an `[f32]` array as halves
(rounded to the nearest), from half `first` (even) of a uint buffer.

**Windows of a buffer.** One shader sees at most `gpu_max_buffer_bytes()`
of a buffer (4 GB on most cards). `gpu_buffer` makes buffers of up to 2^32
floats (16 GB, as the card allows), and `gpu_set_buffer_range(cs, k, ib,
first, n)` gives the shader's buffer `k` the n floats of `ib` from float
`first` on (a multiple of 64): the shader's item 0 is that float. A model
larger than 4 GB is one buffer seen through several windows, or several
buffers; copies, reads and writes reach the whole of it.

**More of KSL for training.** `atomic_add(f[i], x)` on a float buffer adds
x atomically (gradients summed by many runs) and gives the value before.
`log`, `log2`, `exp2`, `tanh`, `tan`, `atan` and `ceil` join `exp` and the
rest. A shader may define functions of its own before its parts, and loop
with `while`:

```
fn gelu(x: float) -> float {
    let t = tanh(0.79788 * (x + 0.044715 * x * x * x));
    return 0.5 * x * (1.0 + t);
}
compute {
    var k: uint = 0u;
    while k < n {
        if k > 8u { break; }
        k += 1u;
    }
    out[item] = gelu(inp[item]);
}
```

A function reads only its parameters and its own variables (no buffers,
uniforms or textures), calls the functions defined before it, and ends
with `return`. `break` leaves a `while` or a loop whose bounds are known
when it runs (`for i in 0u..n`).

**Without a window.** `gpu_open_compute()` opens the card for compute only:
no frame is made, and a card that computes but does not draw (a server's)
is taken. Drawing is refused after it; `gpu_close` and `gpu_open` draw
again.

**The card's memory.** `gpu_memory_total()` is the size of the card's own
memory (Vulkan: its largest DEVICE_LOCAL heap; Metal: the recommended
working set) and `gpu_memory_bytes()` what this program can still take
of it: the driver's budget less what is in use, other programs counted
(VK_EXT_memory_budget, which every desktop driver has; without it the
whole heap). A trainer sizes its pool from it, leaving some room:
`gpu_memory_bytes() / 10 * 9`. The web tells nothing: both are 0.

On the web the browser keeps the buffers: they are written, run and
copied, and drawn, but not read back.

### A headset: `std_xr.kr`

```
if xr_open() == 0 { say(xr_why()); return 1; }   // before gpu_open
gpu_open(1280, 720);
xr_start(XR_STAGE);                  // XR_LOCAL for seated
while xr_frame() {
    if xr_should_draw() {
        var k: i64 = 0;
        while k < xr_eyes() {
            xr_eye_begin(k, color4(10, 10, 20, 255));
            var vp: Mat4 = m4_mul(xr_eye_proj(k, 0.05, 100.0), xr_eye_view(k));
            gpu_set_mat4(prog, "mvp", m4_mul(vp, model));
            gpu_draw(prog, cube, 0);
            xr_eye_end(k);
            k = k + 1;
        }
    }
    if xr_button(XR_RIGHT, XR_SELECT) { xr_vibrate(XR_RIGHT, 0.5, 0.1); }
    xr_frame_end();
}
xr_close();
```

OpenXR, on Windows and Linux: SteamVR, the Oculus app, Windows Mixed
Reality, Monado. Kron finds and loads the active runtime itself (the
registry's ActiveRuntime on Windows, `active_runtime.json` on Linux,
`XR_RUNTIME_JSON` first), so no `openxr_loader` library is needed. Each eye
is a render target of std_gpu, drawn with the usual calls between
`xr_eye_begin(k, clear)` and `xr_eye_end(k)`, which copies it into the
headset's image; `xr_eye_view(k)` and `xr_eye_proj(k, near, far)` are its
matrices (each eye's projection leans to its own side). `xr_head()` is the
head's pose; the controllers: `xr_hand_active(h)`, `xr_hand_pose(h)` (the
grip), `xr_trigger(h)`, `xr_squeeze(h)`, `xr_button(h, XR_SELECT or
XR_MENU)`, `xr_vibrate(h, amplitude, seconds)`, with h `XR_LEFT` or
`XR_RIGHT` (simple controllers, Oculus Touch, Valve Index). `xr_quit()`
asks the runtime to end; `xr_frame()` gives 0 when it has. Without a
runtime or a headset `xr_open()` gives 0 and `xr_why()` says why; on macOS
(no OpenXR runtime) and on the web (WebXR with WebGPU is not in browsers
yet) too.

### What is not here

Kron gives the program the graphics card, the sound, the controllers and
a headset. Augmented reality (passthrough, anchors) and WebXR are not in
the standard library yet.
What a game builds on them -- a game loop, collisions, scene graphs, model
formats -- belongs to libraries written in Kron, outside the language and
its standard library.

---

## 20. The debugger

```
kronc.exe program.kr --debug -o program_debug.exe
```

A debug build stops where it is told and shows every variable. The Kron
extension for VS Code does all of it from the editor: F5 builds the open
file this way and runs it under the debugger; breakpoints are set by
clicking left of the line numbers; F10, F11 and Shift+F11 step over, into
and out of calls; the Variables panel shows the locals of each function on
the stack and the globals of the program's files -- texts, lists, maps,
arrays and structs, field by field.

What a debug build changes: before each statement of the program's own
files there is a call to the debugger (`std_debug.kr`, added by the
compiler; the std_*.kr modules run at full speed, without stops), and
every local stays in memory, where it can be read. It talks to the editor
through its standard input and output; the protocol is described at the top
of `std_debug.kr`. Debug builds are for Windows and Linux x86-64. The main
thread is the one followed; the others run without stops.

---

## 21. Getting started on a new machine

See `GETTING_STARTED.md` next to the compiler: what to install (nothing for
programs nor for the compiler), the first program, the
editor, the tests, building for other systems.

---

## 22. Building the compiler

The compiler is written in Kron, all of it: `kron.kr` is the program, and
it brings in every part through `kron_front.kr` (the calls into Windows,
the buffers, the lexer, the parser, the semantic pass, the code generator,
the import pass, the preprocessor and the driver) and `kron_back.kr` (kasm,
karm, xarm, xwasm and the writers of every file it makes). It is built like
any program:

```
kronc.exe kron.kr -o kronc.exe
```

`BUILD.bat` builds `kronc.exe` from the seed that way, three generations,
and `BOOTSTRAP.bat` checks that it reproduces itself byte for byte. No
assembly file takes part: the compiler compiles itself, its own kasm
assembles it and its own pe_writer writes it.

`kronc file.kr --module` still writes a program's functions alone, as
x86-64 text with no runtime and no entry, for an assembly file to include.
A module has no `main` and exports nothing; its globals start from numbers
written out. A function outside it is named in
`extern "kronc" { fn name(...); }` and called as any other.

---

## 23. Limits

| Limit | Value |
|---|---|
| Parameters per function | 16 |
| Results per function | 6 |
| Locks | 16 |
| Thread stack (Linux, macOS, web) | 1 MB |
| Modules in a program; imports in a file; nesting | 128; 32; 16 |
| Functions; structs; enums | 8192; 1024; 1024 |
| Global variables and constants; struct fields; enum members | 16384; 4096; 4096 |
| Locals per function | 1024 |
| Lists, maps and slices: globals; struct fields; locals per function | 1024; 1024; 256 |
| The source with its imports; the assembly it becomes | 64 MB; 64 MB |
| Machine code; data; labels (Windows, Linux x86-64) | 32 MB; 16 MB; 524288 |
| Machine code; data; labels (ARM64) | 32 MB; 16 MB; 262143 |

Past any of them the compiler stops and names the limit.

- Loops are made faster without changing what they do: `while i < N`
  with `i` counting up from a number 0 or more, `N` a number or a const,
  leaves out the bounds checks of `a[i]` in its body for arrays of `N`
  elements or more; and a loop of only `x[i] = expression;` statements
  (elements at `i`, or at `base + i` with a `base` the loop does not
  change, of real arrays, reals, `+ - * /`) runs two elements at a
  time, each computed in f64 as the one-at-a-time loop computes it (f32
  arrays widened and narrowed), the rest and any failing element one at a
  time as before.
- A function that is one `return` of its `i64` or `f64` parameters, plain
  globals and numbers with `+ - * & | ^ << >> >>>` (reals: `+ - * /`) is
  computed where it is called, with no call (not with `--debug`).
- Texts, lists and maps take a lock only once the program has started a
  thread.
- Reals print with six decimals; from 2⁶³ up they print as `d.dddddde+N`.
  A real inside `+` with a text, or inside a printed list or map, prints
  with the digits it needs: `2.5`, `1.62`.
- A function value keeps copies of the variables it uses; a later change to
  them is not seen by it.
- On Linux, macOS and the web, wait for each thread once.

---

## 24. Testing

```
RUNTESTS.bat            the suite on Windows: compile, run, compare
RUNTESTS.bat /slow      with the 3D rendering programs
LINUXTESTS.bat          the same programs on Linux, through WSL
ARMTESTS.bat            the same programs on ARM64, through WSL and QEMU
WEBTESTS.bat            the same programs as WebAssembly, through Node.js
MACTESTS.bat            builds them for macOS into tests\mac; then, on a Mac
                        with Apple silicon, in the same folder:  bash MACTESTS.sh
GPUTESTS.bat            the graphics card, a window, the sound, the controllers
BOOTSTRAP.bat           the compiler compiles itself; three generations must match
```

`RUNTESTS.bat` also builds `test_debug.kr` with `--debug` and drives it with
`tests\debug\test_debug.in`, as the editor would.

---

## 25. A complete example

```
kron_program
kron_domain shapes;
kron_imports
acquire_domain "std_math.kr";
kron_definitions

enum Kind {
    Circle,
    Square
}

struct Shape {
    kind: i64;
    size: f64;
}

fn area(s: Shape) -> f64 {
    var k: i64 = s.kind;
    switch k {
        case Kind.Circle: { return m_pi() * s.size * s.size; }
        case Kind.Square: { return s.size * s.size; }
    }
    fail "unknown shape" hint "use Kind.Circle or Kind.Square";
}

fn main() {
    var c: Shape;
    c.kind = Kind.Circle;
    c.size = 1.0;
    print(area(c));             // 3.141593

    var q: Shape;
    q.kind = 7;
    print(area(q));             // 0.000000
    if failed() {
        print_fail();           // fail: unknown shape / hint: ...
    }
    return 0;
}
```
