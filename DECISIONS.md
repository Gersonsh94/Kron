# DECISIONS — required reading at the start of every session

> **RULE (29-09-2026, decided by Gerson): nothing in Spanish.** Everything is
> in English -- messages, variable and function names, comments, scripts and
> documentation, in the compiler, the library, the tests and Ganimedes. Only
> the conversation with Gerson is in Spanish.

> **RULE (19-10-2026, decided by Gerson): from now on, all development and
> optimization is in pure Kron.** New work on the compiler is written in
> Kron. The parts still in assembly are not grown: they are rewritten in
> Kron, part by part ("The compiler moves to Kron, part by part"). Until a
> part's turn comes, what it needs is the least change that keeps the
> build and the tests right -- a fix, or the hook a part in Kron calls.

**For Claude:** everything in this file has been DECIDED by Gerson. It is not
reopened, no alternatives are proposed, and nobody asks "are you sure...?". If
a decision looks wrong, say so once, in one sentence, and carry on with what
was decided. Only Gerson changes this file.

If something is not here, then it is asked.

---

## How Kron is presented (decided by Gerson, 07-10-2026)

By the problems it solves, never as "sovereign" or by how it is built:
memory-safe and thread-safe native code, no borrow checker to learn, one
`.exe` with nothing to install, errors that say how to fix them. The
compiler's banner says so: "Memory-safe, thread-safe native code". Inside the
project, the build Kron makes of itself is "the kasm build" or "the kasm
path" -- the precise name, not a slogan.

## Language

- It is called **Kron**. Compiler `kronc.exe`, sources `.kr`.
- Header: `kron_program`, `kron_domain`, `kron_imports`, `kron_definitions`.
- Own executable format: **KRN**, magic `KRN!` (`4B 52 4E 21`), module `krn.asm`.
- All code, comments and symbol names **in English**.
- No aliases for old names.

## Performance

- Goal: **the second fastest**, behind hand-written assembly.
- Measured starting point: **3.89×** slower than assembly (`bench.kr`).
- After the register allocator and the instruction reductions: **3.00×**.
- Working directly on the allocated registers: **~0.9×** (median of five
  runs: 73, 102, 77, 129, 88; noise of ±30 %). In this loop Kron is level with
  hand-written assembly.
- That is the best case: local integers only. Floats, arrays, struct fields
  and call arguments still take the slow path. Integer parameters already go
  to registers.
- Register allocator: **graph colouring over an intermediate
  representation.** Not local allocation. Not a later pass over the `.asm`.

## Direction of Kron (decided by Gerson, 28-09-2026)

Kron aims to cover the five problems today's languages leave open, in this
order:

1. **Memory safety without Rust's learning curve.** Arrays with bounds checked
   by default; `peek`, `poke` and dereferencing only inside an explicit block;
   dynamic memory through arenas. No borrowing, no lifetimes.
2. **Concurrency safe by construction.** Threads share nothing: they talk
   through channels, and the compiler rejects a thread that touches a global.
3. **Friendly to AI-generated code.** Follows from 1 and 2: no memory or
   thread traps, a small grammar, diagnostics with hints.
4. **Performance with ease of use.** A comfortable library (strings, lists,
   dictionaries) and, later, type inference. This is the longest one.
5. **Simple deployment.** Already done: one binary, no runtime, no libc.

**Revised speed goal:** close to optimised C, not equal or above. Safety
checks cost little and the compiler removes them when it can prove them
unnecessary. Close to C is already faster than Go, Java, C#, Python and
JavaScript.

Point 1 goes first because it shapes everything else: changing later how
memory is accessed would break all the code already written, Ganimedes too.

Decisions of point 1:
- **Stepping outside an array goes through the existing `fail` system**, with
  a cause and a hint, and the caller checks it with `failed()`. It does not
  stop the program: that is Kron's way.
- **The block for dangerous code is called `raw { ... }`.** `peek`, `poke`
  and `*p` are only allowed inside it.

**POINT 1 DONE (29-09-2026):**
- **Array bounds.** Local, global and parameter arrays check their bounds in
  `cg_emit_index_value`, which every read and write goes through. An index
  out of range is an implicit `fail`; `main` prints an unchecked failure on
  exit (`__main_exit`). Array parameters declare their size (`v: [i64; 4]`)
  and are checked against it; the semantic pass rejects passing a smaller
  array (error kind 6, at compile time, no runtime cost). Tests:
  `test_bounds`, `test_bounds2`, `test_bounds3`, `test_arrsz_bad`.
- **`raw`.** `peek`, `poke` and `*p` outside `raw { ... }` are a compile error
  (kind 7), at the exact position of the access. `raw` is an ordinary block
  marked `BLOCK_RAW`; only the semantic pass looks at the mark. `raw` is a
  reserved word. Pointer arithmetic does not need `raw`: `p + 1` only computes
  a number, what touches memory is dereferencing. Tests: `test_raw`;
  negatives `test_raw_bad` .. `test_raw_bad4`.
- **Dynamic memory: `std_arena.kr` and `slice<i64>`.** `arena_new`,
  `arena_slice`, `arena_free`, `slice_len`, `slice_get`, `slice_set`. A slice
  fits in one `i64` (position, arena and generation). `arena_free` does not
  give the memory back: it bumps the generation, and every earlier slice
  fails when used. Stepping outside a slice fails too. 256 arenas at once. The parser turns `v[i]` on a `slice<i64>` into
  `slice_get(v, i)` and `v[i] = x` into `slice_set(v, i, x)`. Integers only.
  Using `slice` without importing `std_arena.kr` is an error. Tests:
  `test_arena_lib`, `test_slice`, `test_slice_bad`.
- Fixed on the way: forwarding an array parameter passed the address of the
  slot holding the pointer; the semantic pass never analysed call arguments,
  nor `as`, `trunc`, `inb`, `*p` or indirect calls; `break` and `continue`
  were never generated (they went to `.skip`).
- The `arenas` of the `mmu` block are something else: the bare-metal memory
  map (fixed address, size, growth). They stay as they are.

**POINT 2 (safe concurrency), in progress:**
- **Step 1 done: `std_chan.kr`.** Channels as a library: `chan_new`,
  `chan_send`, `chan_recv`, `chan_close`, `chan_len`. A bounded FIFO of
  `i64` per channel, a pool of one million slots (8 MB) in `.bss`, 64
  channels at once. `chan_recv(c, out)` returns 1 with the value in `out[0]`,
  or 0 when the channel is closed and empty. Test: `test_chan`.
- **Locks 8 to 15 belong to the channels**; programs use locks 0 to 7.
- **Step 2 done: the fail state is per thread.** It used to be one global
  shared by every thread, so two threads failing at once read each other's
  failure. Now each thread gets its own block (flag, cause, hint) the first
  time it fails, found through a TLS slot (`TlsAlloc`/`TlsGetValue`); a
  thread that never failed costs nothing. `main` reserves the slot at start
  (`__rt_init`). The runtime helpers align the stack themselves, because an
  index out of range fails in the middle of an expression. Test:
  `test_tfail`. `chan_recv` still reports the end of a channel through its
  return value, which is the cleaner design anyway.
- **Step 2 done: `thread_yield()`** gives the time slice away
  (`SwitchToThread`). `std_chan` calls it while waiting, so a thread on a
  full or empty channel no longer keeps a core busy.
- **Step 3 done: `shared var`.** Code that can run in a thread may only
  touch globals declared `shared var`. The compiler works out which functions
  can run in a thread -- the ones passed to `thread_start` and everything they
  call -- and rejects any of them that touches a plain global (error kind 8,
  at the exact access, with a hint). An indirect call from such code counts
  every address-taken function as reachable. The check lives in codegen, which
  already resolves every call, `&fn` and global access. `std_chan` declares
  its globals `shared`. Tests: `test_thread`, `test_chan`; negatives
  `test_shared_bad` (direct) and `test_shared_bad2` (through a call).
  Chosen by Claude at Gerson's request, over `raw` for globals and over
  per-module permission: it lists all shared memory where it is declared.
- Still to do: the short syntax.

## Networking (added 06-10-2026, at Gerson's request)

- **`dll_load("x.dll")` and `dll_proc(lib, "name")`**: load a system library
  at run time and get a function's address, called with `call ptr(args)` (the
  Windows convention: four integer arguments in rcx, rdx, r8, r9). Only inside
  `raw { }`: calling into a system library is as delicate as memory by
  address. They use `LoadLibraryA` and `GetProcAddress` from kernel32, so
  `pe_writer` still imports from kernel32 only.
- **`std_net.kr`**: TCP over Windows sockets, written in Kron on top of those
  two: `net_listen`, `net_listen_on`, `net_accept`, `net_connect`,
  `net_send`, `net_recv`, `net_close`. ws2_32.dll is loaded on the first call;
  its function pointers are `shared` globals, written once. Windows returns
  32-bit ints in a 64-bit register, so every result is sign-extended from its
  low half. Indirect calls go in statements of their own, never inside
  another call's arguments, so the stack is aligned. Test: `test_net`
  (loopback only, no firewall prompt).
- Next: UDP if needed, and a server in Ganimedes on top of `std_net`.

## Ganimedes

- Hybrid NoSQL+SQL engine written in Kron.
- **Kron and Ganimedes are separate projects.** Nothing in Kron refers to
  Ganimedes, so moving either folder breaks nothing. The Kron suite does not
  test Ganimedes. Ganimedes has its own `run_tests.bat`, with its references
  in `Schema\expected\`; the only thing it needs from Kron is the compiler
  path (`KRONC` at the top, or `/c:PATH`).
- Files for Ganimedes are delivered for the Ganimedes folder, never for the
  compiler's.
- **32-byte fixed keys.** **Columnar** store (parallel arrays).
- Hash index with **linear probing**, 8-byte slots, tombstones on delete.
- Multi-tenant: **shared and dedicated**. No collection per tenant.
  Mandatory session, tenant in the first word of the key, a stamp on every
  record, a rejection counter.
- **Immutable storage with a Merkle tree**: SHA-256, 128 children per node,
  32 records per leaf. The tree is updated at the checkpoint, not on every
  write, and leaves are hashed in parallel with threads.
- Frontend: the dashboard data is mock; the engine is what is being built.
- **Missing**: `UserRecord.kr` and `Sha256.kr` were not in the folder.
  `Sha256` has to be rewritten for the Merkle tree, and saved in `Schema\`.

## AI goal (stated by Gerson, 30-09-2026)

Gerson wants Kron to be able to build AI: a language model like ChatGPT, and
a brain-inspired AI with regions (hypothalamus and others) working together at
low energy.

Where the limits are:
- **Writing the code of a GPT, small or large**: a language question. The
  code of a small model and a huge one is the same; only the numbers change.
  Kron is at C's level for this (llm.c trains GPT-2 and llama2.c runs a model
  in plain C). Backpropagation is written by hand, as llm.c does.
- **Running a large open model on a PC**: a language and compiler question.
- **Training a large model**: a hardware question (a GPU cluster, data,
  money). No language closes that gap.

What Kron is missing for it, by what blocks most:

| missing | why | status |
|---|---|---|
| `slice<f64>` | weights and activations are reals whose size is only known at run time (read from the model file). **The only real blocker at language level.** | pending; extends `slice<i64>` |
| large memory | weights take from 60 MB to several GB | **done**: each arena gets its own memory from the system (see "Large memory") |
| positioned read | read a large weight file in parts; `loadfile` reads it whole. Ganimedes needs it too | pending |
| wide SIMD (AVX) | matrix products with 4-8 numbers per instruction instead of 2; also needs `RA_FREGS` raised (kasm REX on SSE) | pending |
| fast `exp` and `sqrt` | used millions of times per generated word | pending |
| low-precision numbers: `f16`, `bf16`, 8- and 4-bit integers | large models use them to fit in memory and run faster; Kron computes reals in `f64` | pending |
| hash map | the tokenizer's vocabulary; can be written by hand meanwhile, like Ganimedes' index | optional |
| GPU code generation | only for training large models; a whole new `codegen` | long term |

Channels (point 2) are also what the brain-inspired AI needs: spike queues
between regions. The order of work does not change unless Gerson says so.

## Order of work

- **The next delivery, all in one (Gerson, 12-10-2026):**
  1. **Interoperability**: Kron calls functions of the system's libraries
     on every system (`extern fn ... from "lib"`), and builds libraries
     (`.dll`, `.so`, `.dylib`) whose exported functions follow the system's
     C calling convention. The base of everything below.
  2. **Performance**: the web's registers in wasm locals; reals, arrays and
     calls through the register allocator; fewer ARM64 instructions per
     x86-64 one.
  3. **Language**: `list<T>` and `map<T>` of any type, structs included;
     generic functions; modules with a namespace (`math.sqrt(x)`).
  4. **Tools**: the VS Code extension up to date; a minimal debugger.
  5. **Block C, phones**: Kron as a library for Android and iOS (usable from
     React Native, Kotlin, Swift), and whole apps in Kron with `std_ui` on
     the touch screen.
  6. **3D games** (Gerson, same day): `std_gpu` over Vulkan (Windows,
     Linux, Android), Metal (macOS, iOS) and WebGPU (the web); shaders
     written in Kron and compiled by kronc to SPIR-V, MSL and WGSL; `mat4`,
     `quat`, SIMD vectors; glTF/OBJ models and JPEG textures; `std_audio`;
     gamepads, captured mouse, touch; a game loop and basic collisions
     (the last two, and the model loaders, taken out on 18-10-2026: see
     "Kron is a language, not an engine").
     Verified on Claude's side with software renderers; `GPUTESTS.bat` on
     Gerson's RTX 3060 is the real test, as `MACTESTS.sh` is for macOS.
  - Testing tools on Claude's side only (gcc, the ARM64 cross gcc, QEMU,
    Mesa's software Vulkan, SPIR-V validators, the macOS emulator):
    allowed by Gerson, 12-10-2026. Nothing of them goes into Kron.
- Then Ganimedes. The language comes before Ganimedes.


1. ~~Memory safety (point 1)~~ — **done**.
2. Safe concurrency with channels (point 2).
3. Ganimedes: block format, append-only log, Merkle tree.

## How we work

- Every delivery says **which file, which folder, and which part of the
  system**.
- Complete files. Gerson does not edit by hand.
- Before delivering a rename, search for the symbol in **every** module, not
  only the one being changed. And search **without word boundaries**:
  `TARGET_JPX` does not show up when searching `\bjpx`, and survived two
  renames.
- **Never deliver a module that was not received in this session.** Claude
  works on copies; every fix Gerson makes on his machine leaves Claude's copy
  behind without notice. Delivering it later undoes that fix. If a module
  needs changing, ask for it first.
- Every new label goes after a `jmp` or a `ret`.
- No `push` with an immediate: kasm does not encode it.
- Never load a 32-bit register from `[rsp + displacement]` or
  `[r12 + displacement]`: both bases need a SIB byte and kasm does not encode
  it with a 32-bit destination. `[rsp]` with no displacement works, and so do
  64-bit registers.
- Never keep values in registers across a call to `cg_emit`: it only
  preserves `r12`. Whatever has to survive goes on the stack.
- **kasm does not know `xmm8`–`xmm15`**: it reads them as label names. A load
  fails with an error, but a store assembles into garbage silently. Hence
  `RA_FREGS = 2` (only `xmm6` and `xmm7`) until kasm emits REX on every SSE
  instruction. Do not use `xmm8`+ in emitted code.
- In the encoding corpora, only instructions with a single possible encoding:
  `cmp eax, imm` and `add rax, imm` have two valid ones and NASM and kasm pick
  differently.
- When something cannot be seen, ask for the tool to see it. Do not guess.
- Every phase ends with `BOOTSTRAP.bat` at the fixpoint.
- **The suite tests both build paths** (07-10-2026). `kronc prog.kr` builds
  through kasm and pe_writer; RUNTESTS used to build every test through
  `-S` and NASM only, so the path everyone uses was never tested. Two bugs
  lived there unseen: kasm could not encode `mov qword [rbp-N], imm` (every
  `stream` initialised from a literal), and pe_writer left the file padding
  of `.data` full of leftover bytes, so `.bss` variables did not start at
  zero and the first `fail` of a program crashed. Now `:runtest` builds
  each test both ways and it only passes when both print the reference.
- **How Claude verifies before delivering** (when the session allows it):
  NASM + MinGW `ld` build `kronc.exe` from the modules (stand-ins for `krn`
  and `karm`, which Claude does not have), Wine runs it, and Linux runs the
  ELF output natively. `kasm.asm` also assembles as a Linux object for a
  small harness that lists every line kasm rejects at once. The three-step
  bootstrap runs the same way. This replaces checking with an invented
  `win64_api.inc`: the stand-in must declare only real Windows functions,
  never every missing name (that hid nine missing externs in `main.asm`).
- **`savefile(buffer, length, name)`** -- that order, on every target. The
  first Linux runtime read the name from rcx; `test_load` called
  `savefile(name, buffer, n)`. The two mistakes cancelled out on Linux, and
  on Windows the test wrote nothing and printed nothing -- and that empty
  output had been captured as its reference, so it "passed". A reference is
  only captured after reading it: an empty one is a red flag. `bmp` now
  writes the same image byte for byte on Windows and Linux.
- kasm registers **every** name of an `extern A, B, C` line (only the first
  one or two used to count, silently) and keeps up to 512 names.

## Register allocator

Done and verified, at the fixpoint:

- IR under `emit_bytes`: loads, stores, labels, jumps and the frame are
  structured records.
- Liveness by blocks, interference graph, Chaitin colouring with `rbx`,
  `r12`–`r15`, saved and restored in the frame.
- A simple right operand straight to `rcx`, no `push`/`pop`.
- Compare and jump fused in `if` and `while`.
- Operations on the allocated registers: `add r12, rbx` instead of four
  instructions, when the IR records are consecutive.
- Integer parameters to registers: the prologue stores them as
  `IR_STPARAM`, which becomes `mov rbx, rcx` when the parameter has a register.
- Simple call arguments straight to their register, skipping the stack, when
  every later argument is simple too.
- Floats to registers: a second colouring, for now over `xmm6` and `xmm7`.
- A simple float operand straight to `xmm1`, skipping the stack. Measured with
  `bench_f.kr`: from ~1,785,000 to ~889,000 ticks, **twice as fast**.

`RA_TRACE` and `RA_ENABLE` in `kron_types.inc`, with `RATRACE.ps1` and
`RAALLOC.ps1` to switch them.

Next speed steps, by what weighs most in real code:
1. kasm: REX on every SSE instruction, to raise `RA_FREGS` to 10.
2. Float operations on the allocated registers, like `add r12, rbx` for
   integers.
3. Measure against `gcc -O2` with programs that cannot be reduced to a
   formula.

## Using the compiler (decided by Gerson, 07-10-2026)

- **`kronc program.kr` writes `program.exe` and nothing else**, as a C compiler
  does. The generated assembly goes through the preprocessor, kasm and
  pe_writer in memory; no `.asm` is left on disk.
- **`-S`** writes the generated assembly instead, like `gcc -S`: for reading
  it, or for the NASM audit path. ELF and bare-metal targets have no
  kasm path yet and always write the `.asm`.
- **`--check`** runs every check, the thread rule included, and writes
  nothing. The VS Code extension uses it on every save.
- **`-o path`** names whatever is written: the `.exe`, or the `.asm` with
  `-S`.
- `preproc.asm` (the expanded source of `--assemble`) is written only with
  `-S`.
- The scripts that need the assembly (the NASM path of `RUNTESTS`, `kc.bat
  /nasm`) ask for it with `-S -o` into a temporary folder: no `.asm` ever
  appears in the project folders.
- **Nothing in Spanish anywhere in a build**, labels and variable names of the
  scripts included.

## Platforms (decided by Gerson, 07-10-2026: before Ganimedes goes on)

Four milestones, each with a test that says it is done. Order decided by
Gerson on 07-10-2026: Linux x86-64 complete, then ARM64, then reals and
vectors, then the library.

1. **Linux x86-64.** `kronc program.kr --target=linux` writes a Linux
   executable, no extension, nothing else.
   - **1a done, to confirm with `LINUXTESTS.bat`:** an ELF writer in
     `main.asm` (`elf_write`) and a Linux runtime in codegen's Linux
     preamble -- the same routines as the Windows one, same conventions
     (rcx, rdx, r8; rbx, rsi, rdi, r12-r15 kept), over system calls, no libc.
     Printing, `fail`, bounds, files, time. `_start` calls `main`, so main
     runs with the stack aligned as on Windows. The ELF has one loadable
     segment at 0x400000 with kasm's flat image at file offset 0x80; only
     `dq label` slots (fixup kind 6) need filling.
     `main` ends through `__main_exit` on Linux too: an unchecked `fail` is
     printed there before `exit_group` (a bare exit syscall skipped it).
     Verified 07-10-2026 on Claude's side with the real compiler built from
     these sources and run under Wine, the binaries run natively on Linux;
     on Gerson's machine LINUXTESTS gave 68 of 69, and the one left was
     `test_load`, fixed the same day (below); then 69 of 69 and the seed was
     promoted. The first attempt had only been run through NASM, and kasm
     refused `mov [rsp+8], rdx` in the float printer: **the Linux runtime
     has to be tested through kasm, which is what the compiler uses.**
   - **1b done: command-line arguments, on both systems.** `arg_count()`
     counts them, the program included; `arg_get(i)` gives the address of
     argument i as a NUL-terminated string (std_str's form), an empty string
     when i is out of range. Windows splits `GetCommandLineA` once, double
     quotes grouping; Linux reads argc and argv where `_start` finds them.
     Not `arg(i)`: `arg` is a common parameter name (test_thread uses it).
     Test: `test_args`.
   - **1c done: threads, locks, channels and per-thread `fail` on Linux.**
     `clone` with a 1 MB stack aligned to 1 MB; the bottom of that stack
     holds the thread's fail block, its id (cleared and woken by the kernel
     when it ends) and the mapping, which `thread_wait` releases -- **a
     thread is waited for once**. `__fail_block` finds the block from rsp
     alone; the main thread is the one whose rsp is within its stack limit
     (getrlimit at `_start`, capped at 1 GB) of where `_start` found it. It
     was a fixed 64 MB until 10-10-2026: under QEMU in WSL the thread stacks
     were mapped within 64 MB below the main stack, the threads took main's
     block and `test_tfail` failed on ARM64. No other mapping can sit inside
     the stack limit. Locks are futex words (0 free, 1 taken, 2 with
     waiters) on `xchg`, which kasm now encodes. Checked: 4 threads adding
     a million each under one lock, 40 000 messages through a channel from
     4 producers, 4 000 threads started and waited in a row.
   - **1d done: networking on Linux.** One `std_net.kr` for both systems:
     the `net_sys_*` layer picks its path with `target_os()`, ws2_32 on
     Windows, the kernel's socket calls through `syscall(...)` on Linux,
     with `SO_REUSEADDR` (a server restarts on its port at once) and
     `MSG_NOSIGNAL` (a closed peer is an error, not a signal that kills).
   - Ganimedes' four tests give the same output on Linux as on Windows.
   - **Done when** LINUXTESTS passes with the thread and network tests in
     it (`test_thread`, `test_chan`, `test_tfail`, `test_net`, `test_args`).
2. **ARM64** (added 07-10-2026 at Gerson's request: phones, Apple Silicon,
   Raspberry Pi). Same shape as x86: codegen writes ARM64 text, `karm`
   assembles it, `elf_write` wraps it (machine field AArch64). First target:
   ARM64 Linux (the base of Android and the Raspberry Pi), tested with QEMU
   on both sides (`qemu-user` in WSL). macOS/iOS later: their own executable
   format and signing.
   - State of `karm.asm` on 07-10-2026: an encoder of about twenty
     instructions, every encoding checked against the ARM tools. **Bug in its
     frame layout:** after `stp x29, x30, [sp, #-16]!` and `mov x29, sp`,
     `[x29+8]` is the saved return address, and `karm_str_frame` only takes
     positive offsets -- the first local overwrites the return address (its
     own selftest crashes under QEMU). Locals go below x29 with
     `stur`/`ldur` and negative offsets: checked, it returns 42.
   - **Step 1 done (07-10-2026): karm is a text assembler.** The old
     encoder (twenty functions and a broken selftest, the `--arm` option) is
     replaced. `kronc prog.s --assemble --target=linux-arm64` writes an
     AArch64 ELF (machine 183, 64 KB segment alignment for kernels with 64 KB
     pages). Encodings checked against the GNU ARM assembler on 1523
     instructions; `ARMTESTS.bat` runs the ARM64 tests under QEMU. A `.kr`
     program with that target is refused with a hint until the codegen
     exists.
   - **Steps 2 and 3 done (10-10-2026): `.kr` programs run on ARM64.**
     `kronc program.kr --target=linux-arm64` writes an AArch64 ELF. Not a
     second code generator: codegen generates the Linux program, and
     `xarm.asm` lowers each x86-64 instruction of that text to ARM64, which
     karm assembles. The runtime is the Linux one, lowered the same way.
     Why: one code generator to keep right instead of two, and every
     feature that works on x86-64 works on ARM64 the same day. What it
     keeps of the x86-64 machine, so nothing above it changes:
     - registers map one to one (rax x0, rcx x1, rdx x2, rbx x19, rsp x28,
       rbp x29, rsi x4, rdi x5, r8-r11 x6-x9, r12-r15 x20-x23; xmmN vN);
       x16 x17 are scratch inside one instruction, x10-x15 in the syscall;
     - x28 is the stack, 8 bytes per push as on x86-64, so every frame
       offset holds; the ARM sp is left alone;
     - `call f` is `str x30, [x28, #-8]!` `bl f` `ldr x30, [x28], #8`: the
       caller keeps its return address in the slot the x86 call would use,
       so `[rbp+16]` is still the first stack argument;
     - flags: cmp, test, add, sub and ucomisd set the ARM flags and each
       jcc/setcc condition is mapped by what set them; a condition the
       flags cannot answer is an error, never a guess;
     - `syscall` goes to `__sysx`, which maps the x86-64 call numbers to
       ARM64's and the calls ARM64 only has as *at (open, mkdir, unlink,
       rmdir, rename, dup2). **Kron's `syscall(n, ...)` takes the Linux
       x86-64 numbers on every Linux**, so std_net is one source for all.
     Verified: the 74 programs of LINUXTESTS and the four slow graphics
     tests give the same output on ARM64 (QEMU) as on x86-64, threads,
     channels and sockets included. `ARMTESTS.bat` runs them.
     The cost: about two ARM64 instructions per x86-64 one, a call is three.
     A direct ARM64 generator stays possible later, for speed; nothing
     above xarm would change.
   - Found on the way and fixed: the .bss of a Linux executable started
     wherever .data ended, so the futex words of the locks could be
     misaligned and every futex call failed (EINVAL); locks then spun,
     which on two processors never ended (`test_chan`). .bss is now
     16-byte aligned, as the PE writer already did. Three kasm encodings
     were silently wrong (see Known limits, fixed) and karm dropped data
     items past the sixth on a line.
   - **Done** when the LINUXTESTS list passes on ARM64: it does.
3. **Reals and vectors**: `f32`, the sixteen xmm registers in kasm,
   `slice<f64>`, fast `sqrt`/`exp`, a `print` of reals that does not
   overflow, 4-wide `f32` SIMD. Done when a reals benchmark is close to the
   integer one.
   - **Done 12-10-2026**: arrays packed by element width (`[f32; N]` four
     bytes, `[u8; N]` one), `f32` struct fields stored in four bytes, `print`
     of any real, exponents in literals, `fsqrt` from a bit guess (six Newton
     steps instead of forty) and `fexp` scaling by building 2^k.
   - **Done 12-10-2026 (the rest)**: kasm encodes xmm8-xmm15 (the REX
     bits), the register allocator has ten registers for reals, real moves
     between registers are `movaps` (a `movsd` kept a false dependency on
     the old value: `bench_xmm` went from 114 to 64 ms), `vec4_*` work on
     four `f32` at once (`addps`... on x86-64, `.4s` on ARM64), `vec2_div`,
     and `slice<f64>`. Test: `test_simd4`.
4. **Library**: list, map, string builder, positioned read, time (arguments
   came with 1b).
   Done when a normal program needs no `raw`.
   - **Done 12-10-2026**: std_text, std_list, std_map, std_file, std_time,
     std_os, std_image (see "The library without raw").

5. **macOS on Apple silicon** (Gerson, 12-10-2026: "a y b al mismo tiempo",
   he has an M4). See "macOS" below.
6. **The web** (same request, block B). See "The web" below.

- **Targets by full name**: `--target=windows | linux | linux-arm64 | macos |
  web | krn | bare`. An
  unknown name is an error, never a silent Windows build (it used to look at
  the first letter only).
- `beep` goes through the runtime (`__beep`) like everything else: generated
  code never calls the system directly.
- **`target_os()`**: 1 Windows, 2 Linux, 3 krn, 4 bare -- a constant the
  compiler writes, so one library source can choose its system path.
- **`syscall(num, a1..a6)` is an expression** (its result is rax), only
  inside `raw`, like `dll_load`. It used to be a statement whose result was
  thrown away. On Windows it becomes a `fail` ("syscall exists only on
  Linux"), never the instruction: the kernel's numbers are private there.
  Its keyword token lives in `AST.type_info`, because the generic walks
  follow `left` and `right`. Negative test: `test_syscall_bad`.
- **A global `const` is readable from threads**: it carries the `shared`
  mark for the thread check. Before, a function running in a thread could
  not even use a named constant (found by std_net's `NET_SYS_ACCEPT`).
- The raw error now names every raw-only operation: memory by address and
  the system (dll_load, dll_proc, syscall), not only peek and poke.

## Imports

`acquire_domain` chains. Before pasting anything, `imp_resolve` walks the
imports depth-first (the program's, each module's...) and builds one list in
dependency order, without repeats and cutting cycles. It is pasted whole at
the program's first `acquire_domain`. Limits: 128 modules in total, 16 levels
of nesting (8 until std_http3), 32 imports per file. An import that does not exist stops the
compilation with its name.

- Each module declares in its header what it uses. Whoever imports it does not
  need to know what it depends on.
- **A module is looked for next to the program first** (the folder of the
  `.kr` given to kronc), then as written, relative to the folder kronc runs
  from -- the same order `%include` already used. Before, only the second
  was tried, so compiling `Schema\test_hash.kr` from another folder could not
  find `HashIndexM.kr`. Found on 07-10-2026: Ganimedes' tests had been
  passing on stale `.asm` files left in `Schema\` -- the compile failed
  quietly and the old assembly was assembled instead. One-step compiling
  leaves no `.asm` to fall back on, which is how it surfaced.
- Tests: `test_chain` (a chain of two, a repeated import) and `test_nofile`
  (negative).

## Library

- `std_str`: 31 functions, NUL-terminated strings, the caller provides the
  memory. Test: `test_strlib`.
- `std_arena`: arenas and slices (see point 1).
- `from` is a reserved word in the lexer even though it is not in the
  grammar: check names against the lexer's table, not against the grammar.
- To save an expected output, use `cmd /c "prog.exe > file"`, never
  PowerShell's `>`: it writes UTF-16 and `fc` sees one character per line.

## The library without raw (12-10-2026, Gerson: everything in one delivery)

Delivered as one block, as Gerson asked: no more pieces with a question
between each.

- **Arrays are packed** (the known limit of 07-10-2026 is gone): every
  element takes its type's width in locals, globals, parameters, array
  literals, `&a[i]` and `sizeof`. Signed elements are widened with a shift
  pair (`shl`/`sar`), not `movsx`, which every assembler and translator here
  already knows. `[f32; N]` is stored in four bytes (`movss` +
  `cvtss2sd`/`cvtsd2ss`). Passing an array to a parameter of another element
  type is a compile error (kind 9). Test `test_packed`, negative
  `test_aw_bad`.
- Found on the way: **fields of a global struct** were reached at offset 0
  of the frame (`gq.x = 5` overwrote the saved rbp); an **f32 field** was
  written as eight bytes over the next one; **signed narrow fields** read
  -1 as 255; `&g[i]` of a global dropped the index; `&v[i]` of an array
  parameter pointed into the frame; a function using a global declared
  further down saw none of its type (globals are now recorded in the
  pre-pass). Test `test_fields`.
- **print of reals**: from 9e12 the whole part and the fraction are
  converted apart; from 2^63 it prints `d.dddddde+N`; inf and nan by name.
  Test `test_bigreal`. **Exponents in literals** (`1.5e3`, `2e-6`):
  lexer, kasm's `parse_float`, and a `.0` added for NASM when the literal
  has no point. Test `test_exp_lit`.
- **Thirty-two locks**: 16 to 31 belong to the library, prepared by the
  Windows runtime at start (programs 0 to 7, channels 8 to 15, as before).
- **std_heap.kr** under everything: blocks of 16 B to 1 MB by powers of two
  from 1 MB pieces of system memory (VirtualAlloc / mmap), free lists per
  size, big blocks as their own mapping; and **handles**: slot, generation
  and bit 62, checked on every use, so a freed text fails instead of being
  read. Bit 62 is never set in an address: a function that takes a text
  tells a handle from a string literal by it.
- Every public call of the library takes lock 16, works, gives it back,
  and only then fails: internal functions never `fail` with the lock held,
  they leave a code in `hp_err` that `heap_fail` turns into the cause and
  hint. Test `test_libthreads` (four threads, one list, one map).
- **std_text, std_list, std_map**: texts that grow, lists that grow, maps
  with text keys kept in insertion order (open addressing over an ordered
  entry array). Tests `test_text`, `test_list`, `test_map`.
- **std_file**: whole files, files kept open with a position, raw bytes at a
  position (pread/pwrite, SetFilePointerEx + ReadFile), folders. Linux
  avoids `stat` (its layout differs on ARM64) and `O_DIRECTORY` (its value
  differs): sizes come from `lseek`, folders from `getdents64`. Test
  `test_files`.
- **std_time**: UTC from the system, the calendar by Howard Hinnant's
  algorithms, the time zone from GetTimeZoneInformation or /etc/localtime
  (TZif, the 64-bit block when there is one).
- **std_os**: environment (GetEnvironmentVariableA, /proc/self/environ),
  running commands through cmd or sh, with their output (CreatePipe /
  pipe + fork + execve). Test `test_os`.
- **std_image**: PNG (every colour type and depth, palette, tRNS, Adam7)
  with its own inflate, and BMP; checked pixel by pixel against Pillow.
- **ARM64 system calls**: stat, lstat, access, pipe, fork, vfork, execve,
  readlink, chmod and the *at forms added to xarm's table and shim.
- **std_window**: the wheel, the right button, Ctrl and Shift, a clip
  rectangle, the system clipboard (CF_UNICODETEXT on Windows; CLIPBOARD
  with ConvertSelection / SelectionRequest on X11), and on X11 the
  keyboard's own layout (GetKeyboardMapping; AltGr; dead accents composed).
- **std_ui**: texts accepted wherever text is shown; `ui_edit` with a caret,
  `ui_area` (several lines), `ui_list`, `ui_select`, `ui_tabs`, `ui_radio`,
  menus (`ui_menubar` / `ui_menu` / `ui_menu_item`), `ui_image`, clipboard.
  An open menu or dropdown is an overlay: drawn last, in `ui_end`, and the
  controls under it ignore the mouse (its rectangle from the frame before).
  `notes_demo.kr` is a complete program built only from these.
- kasm learned `movss`, `cvtss2sd`, `cvtsd2ss`, `mov [rbp-N], r8/r16/r32`,
  `mov r32, [rbp-N]`, `movzx r, [rbp-N]`; karm `ldurb/sturb/ldurh/sturh`;
  xarm `movss` and the conversions.

## Programs with controls: std_ui.kr (11-10-2026, Gerson: real programs)

- **Kron draws its own controls** on a std_window window: text, buttons,
  boxes to type in, checkboxes, switches, sliders, progress bars, cards.
  Decided over the system's native controls because Linux has none without
  a C library (GTK, Qt), and Kron uses none: drawn by Kron, a program is the
  same on Windows, Linux and ARM64.
- **The look is current, not 1995** (Gerson rejected the first, flat
  version on sight): Inter for the letters, anti-aliased with 16 levels;
  corners rounded and smoothed (4 x 4 samples a pixel); soft shadows made of
  faint outlines; a light and a dark theme (`ui_dark`) with an accent color
  (`ui_accent`); hover and press eased over a few frames.
- **Immediate mode**: each frame the program states its controls and each
  answers what happened to it in that frame (`if ui_button(...)`). No
  objects to create or free. A control is known by its x and y.
- **The letters**: Inter (SIL Open Font License) regular and semibold at
  15 px and display semibold at 30 px, for the 191 printable characters of
  Latin-1 (accents, ñ, ¿ ¡, ×, ÷), a hex digit of coverage a pixel, kept in
  std_ui.kr and decoded at the first ui_begin (185 KB of pixels). Text is
  UTF-8 like the source; typed Latin-1 goes into the boxes as UTF-8.
- **std_window gained**: typed characters with shift and caps lock
  (`window_char`: WM_CHAR through TranslateMessage on Windows, a US-layout
  table on X11), presses and releases counted per frame (a click shorter
  than a frame used to be lost), `window_pixel_at`, `window_width/height`.
- **Found on the way and fixed**: a string literal past about a thousand
  characters was cut short without a word (one `db` line, longer than the
  assemblers' line buffers): codegen now writes 64 bytes a line, and xarm
  refuses a line it cannot hold instead of cutting it (`test_longstr`).
  kasm encoded `test dword [rel x], imm` as an add that wrote to x
  (`test_kasmfix` checks it).
- Verified under a virtual display: ui_demo on Linux, ARM64 (QEMU) and
  Windows (Wine) -- typing with shift, backspace, checkbox, slider, button;
  the calculator: 75*13 = 975, /3 = 325, 1/8 = 0.125.

## Windows to draw in (11-10-2026, Gerson's choice over a console-only flag)

- **`std_window.kr`**, in Kron: one window per program with its own picture
  (32 bits a pixel, at most 2 097 152), drawn with window_pixel / rect /
  clear and put on screen by `window_show`, which also reads the keyboard
  and the mouse. Same key codes everywhere (Windows' virtual keys).
- Windows: user32 and gdi32 through `dll_load`. The window class's
  procedure is `DefWindowProcA` itself, so there is no callback into Kron:
  `window_show` reads the input as it passes through PeekMessage, and a
  closed window is seen with `IsWindow`. StretchDIBits draws the picture.
- Linux, x86-64 and ARM64: the X11 protocol spoken over
  `/tmp/.X11-unix/X0` (then X1) with system calls -- no library. No
  authorization is sent: WSLg and local desktops accept that; a server that
  insists is a clear fail. WM_DELETE_WINDOW for the close button, fixed
  size hints, PutImage in bands under the request limit, events read
  without blocking.
- **`call ptr(args)` follows the Windows convention fully**: any number of
  arguments, the fifth on at [rsp+32]. Past the fourth they used to be
  dropped without a word. And every such call aligns rsp to 16 (saving the
  old one): inside an expression with temporaries pushed it was off by 8,
  and LoadCursorA crashed. `test_dllcall` (nine and twelve arguments, a
  call inside an expression).
- **`--window`**: the PE says GUI instead of console, and Windows opens no
  console for the program.
- Verified under a virtual X display: the Linux, ARM64 (QEMU) and Windows
  (Wine) builds of `window_demo.kr` draw the same picture and get the same
  keys and clicks.
- kasm learned `mov [rsp+N], reg64`; xarm turns `pop rsp` into a plain
  load (writeback into the base register is undefined on ARM64).

## Language, block A (12-10-2026, Gerson: blocks A and B in one delivery)

- **Failure traces.** `print_fail` (and the failure printed at the end)
  names the function and line where it happened and each call that led
  there: `  at NAME (FILE:LINE)`, `  called from NAME (FILE:LINE)`. How: the
  fail block has room for eight addresses; `__fail_raise` walks the frames
  (`rbp` chain) and keeps the return addresses; each function has a record
  (its start, its end, its name, its file and its line table) chained from
  `__kron_trace`, and the lines are labels emitted only at call and fail
  sites, so nothing runs while nothing fails. The library's lines come
  first, then the program's. Test: `test_trace` (threads included).
- **`text` is a type.** It prints as its words, `==`/`!=` compare bytes, `+`
  joins texts, literals, integers and reals (reals with the digits they need).
  A `text` declared from a literal is a text of its own (`text_add` grows
  it). The type travels in the AST (`col` bits 8-15) so `print`, `==` and
  `+` know a text from a number; `var x = f()` takes f's result type.
  Test: `test_texttype`.
- **`list<T>` and `map<T>`** (`T` = `i64`, `f64`, `text`): created empty when
  declared, `[a, b]` literals, `l[i]`/`m[k]` rewritten by the parser into
  the library calls, `for x in l`, `print` of the whole collection. A
  global initializer that is not a constant runs when `main` begins.
  Tests: `test_collections`, `test_list_bad`, `test_listshow_bad`.
- **Up to four results**, `-> (T1, ..., T4)`, returned in rax, rdx, r8, r9
  (reals as their bits, the first one also in xmm0); `var a, b = f();`,
  `a, b = f();`, `_` skips one; a call used as a value gives its first
  result. Test: `test_multi`.
- **Functions as values and closures.** A value of type `fn(T) -> R` is the
  address of a record: the code, then copies of the variables it uses, made
  when the `fn (...) { }` expression runs (captured by value: a function
  value never shares a variable with the code around it, so it can go to
  another thread without a race). The record goes along
  as a hidden last argument. A named function is a record with no copies
  (`__fnrec_NAME`). Records come from `__clo_alloc`, 1 MB chunks under a
  spin lock. Calling something that is not a function is a compile error
  (it used to jump to address 0). Tests: `test_fnvalues`, `test_nofn_bad`.
- `s.field(...)` is refused with "call it through a variable": the call
  would go through `s`. A struct field of type `fn` works through
  `var f = s.field; f(x)`. Test: `test_fieldcall_bad`.

## The web (block B, 12-10-2026)

- **`--target=web`**: `xwasm.asm` lowers the Linux x86-64 text to a
  WebAssembly module -- one more lowering beside xarm, so every feature is on
  the web the day it works on Linux. The module imports `env.syscall` (the
  Linux x86-64 numbers) and its memory; `web/kron_web.js` answers the calls
  as Linux would (the real disk under Node.js, folders in memory in a
  browser). Why this way and not a second code generator: the same reason as
  xarm. Why not WASI: a page has no WASI, and Kron already speaks Linux.
- Registers are wasm globals; a code address is an instruction index and a
  slot of the function table; non-local labels are functions, jumped-to
  local labels are blocks under a `br_table` loop; the flags are known at
  compile time by what set them; `xchg` with memory is an atomic exchange.
- **Threads on the web**: shared memory, one instance of the module per
  worker, `clone` starts one, `futex` is `Atomics.wait`/`notify`, the end of
  a thread clears and wakes its id word as Linux does. The page needs the
  COOP/COEP headers: `web/kron_serve.kr` (a server in Kron) sends them, and
  when a server does not, `kron_web.js` installs itself as a service worker
  that adds them. Without shared memory the program still runs, without
  threads (`thread_start` fails with its cause).
- **Windows on the web**: the page draws: each `window_show` sends the
  picture to the page, and the page sends the keyboard and the mouse
  through a ring in shared memory. A worker never shows a canvas of its own
  while its loop runs, so OffscreenCanvas was dropped.
- Files `NAME.wasm`, `NAME.html`, `kron_web.js`; the compiler carries
  `kron_web.js` (`include/web_host.inc`, made by `web/make_host.kr`) and
  writes it beside every program, so host and program always match.
- Call 1100 (not a Linux call) tells the layer under the Linux program:
  ENOSYS on Linux, 1 macOS, 2 the web. `os_name()` and `std_window` use it.
- **Done** when WEBTESTS (Node.js) passes: 90 of 90 (test_os and test_net
  are not in it: a page has no processes and no sockets).

## macOS (12-10-2026)

- **`--target=macos`**: the Linux ARM64 program with a macOS shim in place
  of the Linux one (`xarm_set_os(1)`), assembled by karm at 0x100004000 with
  each section on a 16 KB page, in a Mach-O written by `macho.asm`. The shim
  converts numbers, flags (`open`, `mmap`, sockets), structures (`stat`,
  `getdents`, `sockaddr`), errors (carry flag, errno numbers) and the calls
  macOS does not have (`clock_gettime` from the counter and
  `gettimeofday`, `nanosleep` as `select`, `getcwd` with `F_GETPATH`,
  `/proc/self/environ` from dyld's `envp`, `futex` as `__ulock_wait/wake`).
- Threads are pthreads: `pthread_create` and `pthread_detach` are the only
  imports (dyld binds them); a raw `bsdthread_create` would need
  libpthread's own entry. The thread runs Kron's function on Kron's stack
  (x28) as `__thread_start`'s child does on Linux.
- The file is laid out as LLVM's linker lays out its own: `__PAGEZERO`,
  `__TEXT` (header page, code), `__DATA` (data, bss), `__LINKEDIT` (rebase,
  bind, exports, symbols, signature). PIE: karm records every `dq` of an
  address in .data and the rebase opcodes list them. The code signature is
  ad hoc and linker-signed (SHA-256 of each 4 KB page), what Apple silicon
  requires and what a linker writes.
- Windows on macOS come later (Cocoa through the Objective-C runtime);
  until then `window_open` fails and suggests `--target=web`.
- Verified without a Mac: llvm-objdump reads every field; the signature's
  hashes are recomputed; the 92 programs of the suite pass under
  an emulator on Claude's side (arm64 with unicorn, plus the XNU calls the shim
  makes, loading at a slide, threads in turns, sockets, fork and exec).
  **Done** when `MACTESTS.sh` passes on Gerson's Mac.

## Fixed 12-10-2026

- kasm: `db 0x51, 0x52` gave one byte -- the number skipper stopped at the
  `x` and ended the list, and every label after it moved. Test: `kasmdb`
  (ENCLIST). The compiler's own tables are written in decimal, so a seed
  built before the fix assembles them right.
- The modules are spliced into one unit (`kron_all.asm`), so a label
  defined in two modules silently resolves to the first: xwasm's `i_add`...
  took xarm's. Every module's labels must be unique; the NASM audit build
  reports only the global ones, so check with a scan of the labels before
  adding a module.
- karm: `neg qword [rel x]` and `cmp dword [reg + reg*4], imm` are not in
  kasm's set; karm uses a register for both.
- Code outside any function (a `}` too many) was taken as a TITAN module
  declaration, which swallowed every function after it; the error came
  later as "unknown function". Only a module keyword starts a module now;
  anything else there is a syntax error that asks about the `}`. Test:
  `test_stray_bad`.
- `std_window`: a key keeps the modifiers held when it went down; a quick
  Ctrl+C pressed and released within one frame read as a plain C, because
  Ctrl was already up when the program read the key (found testing the
  clipboard in a browser; the same on X11 and Windows).

## Fixed 11-10-2026 (codegen)

- Unary minus on a real took the integer path: the bits of the double were
  negated as an integer and converted, and a literal was never loaded, so
  `print(-1.5)` printed `-1.000000` and `var y: f64 = -2.25` held -1. Found
  while checking the manual's examples. Now `-x` of a real is `0.0 - x`,
  computed as a real. `test_fneg` is in all three suites.

## Fixed 10-10-2026 (kasm)

- `cmp`/`test byte [base + index +- N], imm`: the N and the scale were
  dropped, and `test` was encoded as `add` -- it wrote to memory.
- `mov [rel label + N], reg`: the +N was dropped, the store went to label.
- `[rel label + N]` took only `+` and a plain number right after the name:
  `[rel x + 32]` lost its 32 and `[rel x + 2*8]` meant x + 2.
  `test_kasmfix.asm` (in RUNTESTS' assembler list) checks all three.

## The big delivery (13 to 18-10-2026, Gerson: everything in one zip)

What Kron lacked to be used for real programs, in one delivery: calling C
and being called by it, speed, the language features a large program asks
for, tools, phones and the graphics card.

- **extern blocks**: `extern "lib.so.6", "lib.dylib", "lib.dll" { fn ... }`,
  the first library that loads; calls only inside `raw { }`. The executable
  stays free of a C library unless a program uses `extern`: then a Linux
  program is linked dynamically, a Windows one flushes the C library's
  buffers at exit.
- **--lib** builds .dll, .so and .dylib; `fn export` is what C calls; the
  globals get their values on the first call. `c_fn` and `c_call` for
  callbacks. `--target=android` and `--target=ios` build libraries only; an
  app is a thin shell around one (templates/).
- **Speed on the web**: the x86-64 registers are wasm locals inside a
  function, synchronised at calls and returns -- 2 to 4 times faster.
  Codegen: left-leaf binary operations without push/pop, shifts by a
  constant.
- **Struct values** (copies on assignment, parameters, results through a
  hidden destination in r11), `list<S>`, zero-initialised locals,
  **generics** by copying (`f<T>`, `S<A, B>`), **module names**
  (`module.name`, `acquire_domain "x.kr" as m;`). Generics and module names
  are a pass over the tokens before the parser: the parser and everything
  after it never see a template.
- **3D**: one API, `std_gpu`, over Vulkan, Metal and WebGPU; shaders in KSL,
  a language in Kron's style that `std_shader` translates to SPIR-V, MSL and
  WGSL -- no shader compiler to install. The frame is read back and shown in
  the window `std_window` already has, so every system shows it the same
  way. Blending is on by default. Everything 3D is written in Kron
  (`extern` for Vulkan and Metal, the web host for WebGPU).
- **External tools only to test**: Mesa's lavapipe, the Vulkan validation
  layers, spirv-val, naga, Dawn, gcc, QEMU and PIL checked the work on
  Claude's side; nothing of them is in Kron or in the delivery.
- **The debugger** is in the language, not in a debugging API: `--debug`
  puts a call before each statement of the program's own files and keeps
  locals in memory; `std_debug.kr` speaks a line protocol on the standard
  input and output; the VS Code extension turns it into the Debug Adapter
  Protocol with no package. Windows and Linux x86-64 for now.

## Kron is a language, not an engine (18-10-2026, Gerson)

"Do only what belongs to the language." The compiler and its standard
library give a program the machine: memory, threads, files, the network,
windows, the graphics card (`std_gpu`, `std_shader`, `std_math3d`), sound
(`std_audio`), controllers (`std_gamepad`), data formats (`std_image`,
`std_json`). What a game or an engine builds on top -- a game loop,
collisions, model loaders, scenes, presenting frames as fast as the
monitor allows -- is not part of Kron and does not go in this repository.
`std_game`, `std_collide`, `std_model`, `templates/game3d.kr` and their
tests were taken out on this date; they were written to show the language
can carry a 3D game, and they work, but they belong to a library of their
own. Future work here is the language: the compiler, the standard library
at the level above, the tools (editor, debugger) and the targets.

## Without NASM and GoLink (18-10-2026, Gerson)

"We have to separate from NASM and GoLink now." Nothing in the repository
uses them any more:

- The compiler already built itself with kasm and pe_writer (BUILD.bat,
  BOOTSTRAP.bat). RUNTESTS.bat built every test twice, once through NASM
  and GoLink as an audit; it now builds each one the way `kronc prog.kr`
  does, and only that. The encoding tests compare kasm's bytes with
  references in tests\enc (made by kasm, each checked opcode by opcode
  against another assembler once, on Claude's side, as all external tools
  are used); the programs that only have to compile are built with kronc.
- The bare-metal paths: kasm learnt `org`, `align`, `times` with an
  expression, data values that are expressions of labels, and `mov crN,
  r64` / `mov r64, crN`. The 16-bit MBR and the 32-bit Multiboot entry are
  written as the bytes of each instruction, the instruction beside them,
  with labels for every address and distance. The MBR had never booted (its
  page tables sat at 0x70000, past what a 16-bit address reaches, and the
  disk image was shorter than what it read); it now builds its tables at
  0x1000 and BUILDOS.bat pads the image. Both paths boot in QEMU.
- Removed: BUILD_NASM.bat, SPLICE.bat, SELFHOST.bat, DIFFGEN.bat and
  PETESTS.bat (they existed to compare kasm with NASM), the /nasm option of
  kc.bat, and nasm.exe, GoLink.exe and kronc_nasm.exe from the folder.
  `kronc -S` still writes the assembly text, in the syntax kasm reads.

## The compiler moves to Kron, part by part (19-10-2026, Gerson)

"Let's go part by part, I want nothing half done." The compiler is
rewritten in Kron one part at a time. The hand-written assembly is the
seed it grows from: a part rewritten in Kron replaces its assembly, it is
not kept beside it. A part is delivered whole or not at all: written in
Kron, running inside the compiler, giving exactly what the assembly gave
(checked token by token or byte for byte), with the fixpoint and every
suite green.

How a part is built:

- `kronc part.kr --module` writes the part's functions as x86-64 text,
  `part_kr.asm`, with nothing of a program: no runtime, no entry, no
  failure traces, no debugger hooks. kron_all.asm includes it, so kasm
  still builds the whole compiler alone, from text. The part's globals
  and constants carry its name (`__g_lexer_klx_pos`): parts compiled apart
  may import the same constants. Its functions keep their names, which the
  hand-written code calls. A module refuses what it cannot have: `main`, a
  global whose first value has to be computed, `export`.
- Each part is a compilation of its own, so no one compilation has to
  hold the whole compiler: the token, AST and code buffers stay as they
  are.
- The generated `_kr.asm` files are committed, so a seed that knows no
  `--module` still builds. `KRONPARTS.bat` makes them again; BUILD.bat
  and BOOTSTRAP.bat call it with stage1 (boot1) and stage2 (boot2), so
  the fixpoint covers the parts in Kron too.
- Inside the compiler there is no runtime: a part reaches memory with
  peek and poke, and its arrays through their address, so nothing calls
  a bounds check or `fail`. A small hand-written file is the door to each
  part: the old entry names, every register but rax kept.
- kasm reports a label defined twice (the `equ` lines every module's
  headers repeat aside): two parts can no longer clash in silence.

Part 1, the lexer (done 19-10-2026): `lexer/lexer.kr`, with
`include/tokens.kr` (the token numbers, the same as include/kron_types.inc;
it was `lexer/tokens.kr` until the parser needed it too), and
`lexer/lexer.asm` as its door. It gives the same tokens as the
assembly lexer on every `.kr` file of the repository and on 2,500
generated files, and `kronc -S` of every test is the same text. One
behaviour changed on purpose: a character Kron does not use (`@`, `#`, an
`é` outside a text) used to end the file there without a word -- what
came after it was not compiled at all. It is now an error with its line
and column, and so is a text with no closing quote.

Part 2, the parser (done 19-10-2026): `parser/parser.kr` and the files it
imports -- `parser_state.kr` (every global and constant of the parser),
`parser_stmt.kr` (statements, functions, structs, types),
`parser_expr.kr` (expressions), `parser_titan.kr` (isa, boot, mmu, isr,
config, sched, sys) and `parser_ng.kr` (the pass over the tokens for
generics and module names) -- with `include/ast.kr` (the tree's node and
its numbers, the same as include/kron_types.inc) and `parser/parser.asm`
as its door. The 10,000 lines of assembly are gone. It builds the same
tree as the assembly parser -- every node, every field, the tables codegen
reads, the same error at the same token with the same message -- on every
`.kr` file of the repository and on 3,500 programs made by changing,
dropping and repeating tokens of the tests, and `kronc -S` of every test
is the same text.

- The parser's globals are the module's: main and codegen read them as
  `__g_parser_par_used_slice`, `__g_parser_par_ps_decl` and the like.
- In a part, `extern "kronc" { fn name(...); }` names a function of the
  compiler in another part or in the hand-written code; the call is a
  plain Kron call (the parser asks the lexer for a keyword's text so).
- A global or constant is declared before the first function that passes
  it as an argument (the semantic pass reads the file in order): that is
  why `parser_state.kr` holds them all and is imported first.

Part 3, the semantic pass (done 19-10-2026): `semantic/semantic.kr`, with
`semantic/semantic.asm` as its door; the symbol table, the checks of raw,
of arrays passed to functions and of arenas, and the closest-name hint
are all in Kron now. It stops the same programs with the same error, at
the same line and column, with the same hint, as the assembly did -- on
every `.kr` file of the repository, on the 3,500 programs of part 2 and on
2,500 more made by misspelling names, dropping `raw`, changing sizes and
bases and making targets something that cannot be assigned to -- and
`kronc -S` of every test is the same text. A statement chain and the
program's chain of declarations are walked in a loop, not one call deeper
per statement.

Part 4, the code generator (done 19-10-2026): `codegen/codegen.kr` and the
files it imports -- `cg_state.kr` (every global and constant),
`cg_ir.kr` (the output, the records of a function, the register
allocator), `cg_hdr.kr` (the preambles: Windows, Linux, bare metal, a
library), `cg_run.kr` (the pre-pass, the walk, the thread check),
`cg_titan.kr` (isa, boot, mmu, isr, config, sched, sys), `cg_fn.kr` (a
function: its frame, parameters and results), `cg_vars.kr` (locals,
loops, arrays and literals written in place), `cg_types.kr` (texts, lists
and maps; several results), `cg_fnval.kr` (functions as values, extern
blocks), `cg_ext.kr` (calls into system libraries, a library's exports),
`cg_kt.kr` (intrinsics, failure traces, debugger hooks, structs and
enums), `cg_expr.kr` (conditions, leaves, globals, reals), `cg_struct.kr`
(struct fields and values, `list<S>`) and `cg_emit.kr` (one function per
kind of node) -- with `include/defs.kr` (the constants of
include/kron_types.inc it needs that tokens.kr and ast.kr do not hold)
and `codegen/codegen.asm` as its door. The 20,559 lines of assembly are
gone; the door is 270. `kronc -S` writes the same text, byte for byte, as
the assembly code generator did: on every `.kr` file of the repository,
for every target (windows, linux, linux-arm64, web, macos, bare, krn),
with `--debug`, with `--lib` and with `--check`, on the 6,000 programs of
parts 2 and 3, and for the four parts of the compiler compiled with
`--module`.

- main.asm sets `cg_debug`, `cg_as_module` and `cg_mod_tag` and reads
  `dbg_which`: they stay in the door, which hands them over at
  `jup_codegen_run`. Three small routines of the door go the other way:
  the line map (`lmap_lookup`, in main.asm), the bits of a real literal
  (kasm's `parse_float`, so the two always agree) and the parser's tables
  of `ptr<S>` and `list<S>` declarations.
- `cg_emit`, one jump over 71 kinds of node in the assembly, is one
  function per kind; a chain of blocks is walked in a loop.
- Every table holds 64-bit slots, whatever width the assembly gave it;
  where the assembly kept a value in 32 bits and wrote it out as a number,
  `emit_u32` writes it the same way.
- The tokens the code generator makes itself (`list_get_n`, `text_add`,
  `__kron_lib_init`, the fields of `stream`...) are built at its start, in
  one table.
- A file imports 16 others at most: `cg_state.kr` imports the three
  headers, so `codegen.kr` stays within it.

Part 5, the assembler (done 19-10-2026): `kasm.kr` and the files it
imports -- `ks_state.kr` (every global and constant), `ks_core.kr` (bytes,
REX, ModRM and SIB, labels, externs and fixups, operands, numbers and
expressions, the line tokeniser), `ks_pass.kr` (the two passes, the
directives, the fixups, the flat image), `ks_encode.kr` (the instructions)
and `ks_enc_mov.kr` (mov and xchg) -- with `kasm.asm` as its door. They
stay at the top of the repository, where kasm has always been. The 8,102
lines of assembly are 4,232 of Kron and a door of 228. It writes the same bytes as the assembly kasm: the
whole compiler, `kron_all.asm`, assembles to the same executable with the
one and with the other; so does every `.kr` file of the repository, built
for every target, with `--debug` and with `--lib`; and 2,000 generated
assembly files give the same bytes, or the same errors with the same
numbers.

- `parse_float` stays where karm, xwasm and the code generator call it:
  the door turns the bits the Kron side computes into xmm0, so every part
  reads a real the same way.
- A line kasm cannot encode is reported with two numbers, the kinds of its
  operands. A form that never reads an operand reports what the assembly
  happened to hold in those registers -- the bytes of the source still to
  read, and its length -- and so does the Kron one: the reports are the
  same, number for number.

## The rest of the assembly goes to Kron, piece by piece (Gerson, from 26-10-2026)

Gerson's order, ten pieces: 1 imports, 2 the PE writer, 3 the ELF writer,
4 the Mach-O writer, 5 wasm (what goes beside the .wasm: the page and the
host), 6 the KRN writer, 7 xarm, 8 xwasm, 9 karm, 10 main (the bridge
goes). Each piece keeps a door in assembly
with the names the rest of the compiler calls, and the door saves the
registers the old code kept; each writes the same bytes as the assembly it
replaces, checked file by file before it is delivered.

- Pieces 1 to 3 (26 and 27-10-2026): `imports.kr`, `pe_writer.kr`,
  `elf_writer.kr`, each with its door.
- Piece 4, Mach-O (01-11-2026): `macho_writer.kr`, 1,583 lines of
  `macho.asm` become a door of about 80. The header and load commands, the
  rebase and bind opcodes, the export trie of a dylib, the symbols and the
  ad-hoc code signature with its SHA-256, in Kron. The same bytes as the
  assembly for every program of RUNTESTS.bat built for macOS (122), and for
  dylibs for macOS and iOS; each page's SHA-256 in the signature checked
  against another implementation.
- Piece 6, KRN (01-11-2026), taken before 5 because it is small:
  `krn_writer.kr`, `krn.asm` its door. The same bytes for every program
  built with `--target=krn` (123). The door keeps every register but rax:
  main holds the file's length in r11 across `krn_get_image`.
- Piece 5, wasm (01-11-2026): `web_writer.kr`, what was `web_write_host` in
  main.asm -- NAME.html, the page that opens NAME.wasm, and kron_web.js, the
  host, beside it. main.asm keeps `web_write_host` as its door and the
  names, buffers and texts it reads; the host's script stays data, in
  `include/web_host.inc` (made by `web/make_host.kr`). The same three files
  for every program of the suite built for the web, and for output names
  with folders, with several dots and with none. The .wasm itself is
  written by xwasm (`xw_module`), and goes with piece 8.
- Piece 7, xarm (01-11-2026): `xarm.kr`, the pass that lowers the x86-64
  text to ARM64 text, in Kron: the reader of lines and operands, the
  register map, the flags and the conditions they answer, every
  instruction's ARM64 form. `xarm.asm` keeps the door: `xarm_translate`
  and the setters and error getters main calls; the reader xwasm shares
  (`xa_read_line`, `xa_split`, `xa_parse_ops`, `xa_find_reg`,
  `xa_parse_num` and the rest), each with the registers it always took and
  gave; the state xwasm reads by name (`xa_line`, `xa_ops`, `xa_err` and
  the rest), one block the Kron code reaches through `xa_get_state`; and
  the system call shims appended to every program, data the Kron code
  takes through `xa_get_tail`. The same ARM64 text (`-S`) for every program
  of the suite for Linux ARM64 and for macOS, libraries included, and the
  same .wasm, page and host for the web, xwasm reading through the door.
- Piece 8, xwasm (02-11-2026): `xwasm.kr`, the pass that lowers the x86-64
  text to a WebAssembly module, in Kron: its three passes, the labels and
  their scopes, the functions and the blocks of their dispatch loops, the
  registers as locals and globals, the flags as locals, every
  instruction's wasm form, and the module itself (`xw_module`: the
  sections, the start and the thread entry, the data image). It reads the
  x86 text with xarm.kr's reader, calling its `xl_` functions, so the
  register-convention doors xarm.asm kept for it are gone; xarm.asm keeps
  the state block both read. `xwasm.asm` is a door of about 70 lines:
  `xwasm_translate` and the error getters. The same .wasm, page and host
  for every program of the suite built for the web, and the same ARM64
  text as before for Linux ARM64 and macOS, libraries included.
- Piece 9, karm (02-11-2026): the ARM64 assembler in Kron, in three parts
  of one design: `karm_core.kr` (the two passes, lines, labels and their
  hash, expressions, registers, memory operands, emission, the
  directives, the wide immediates), `karm_alu.kr` (mov, add and sub, the
  logical forms and their bit masks, shifts, selects, extensions) and
  `karm_mem.kr` (loads and stores, pairs, exclusives, branches,
  adr/adrp/adrl, reals). `karm.asm` is a door of about 150 lines: the
  karm_ names main and the ELF and Mach-O writers call. The same bytes as
  before for every program of the suite built for Linux ARM64 and for
  macOS, for the libraries for Linux, macOS and iOS, for arm_check,
  arm_hello and arm_corpus (still the GNU assembler's bytes), and the same
  errors for arm_bad.
- Piece 10, main, goes in parts, each checked and delivered alone: 10a
  the assembly preprocessor, 10b the imports and the files, 10c the
  command line and the output names, 10d the driver; what stays in
  assembly at the end is the entry point and the calls into Windows.
- Piece 10a (02-11-2026): `main_pp.kr`, the preprocessor kasm, xarm and
  xwasm read through (`%include`, `%define`, `%macro`), what was
  `asm_preprocess` in main.asm. main.asm keeps `asm_preprocess` as its
  door, `read_file`, and the two buffers an included file is read into
  (`pp_buffer`). The compiler the old preprocessor builds from
  kron_all.asm and the one the new preprocessor builds are the same file,
  byte for byte, and so is every program of the suite for Windows, Linux,
  Linux ARM64, macOS, the web and KRN.
- Piece 10b (02-11-2026): `main_io.kr`, what main does with files and
  messages besides the calls into Windows: `imp_read` (a module's bytes for
  the import pass, next to the program first, each in its own place of a
  64 MB pool, which moved from main.asm into the module), `imp_have`, the
  line map (`lmap_lookup`), the source line with its carets under an error
  (`print_error_line`) and `print_u64`. main.asm keeps their doors, with the
  registers its callers use; the calls into Windows (`read_file`,
  `write_file`, `print_string`, and `print_bytes`, new: a run of bytes to the
  console); and, through getters, the buffers parser.asm and main still
  read (the program's name, the expanded text, the line map). The same
  output and the same exit code as before for every program of the suite on
  every target, and the same messages for the 44 programs that must be
  refused.
- Piece 10c (03-11-2026): `main_cli.kr`, the command line and the output
  names: the input and the options after it (-o, -S, --check, --debug,
  --window, --lib, --module), --target= and --bare, the flags looked for
  anywhere (--dump, --assemble, --pe, and --jpx, the old name --krn still
  answers to), the names of the output and of the .asm, a module's tag.
  main.asm keeps their doors, the buffers and flags the rest of main reads
  (one table of their addresses, `mn_addr`), and the call into Windows
  that gives the command line (`os_cmdline`). The same files, output and
  exit code as before for 47 command lines (quotes, folders with spaces,
  several dots, no extension, tabs, every target, the flags and their
  near misses, none at all), and for every program of the suite on every
  target.
- Piece 10d, the driver, goes in parts too. 10d-1 (03-11-2026):
  `main_drv.kr` has what main does before the output -- the command line
  checked (`md_start`: the target, --lib, --debug, --module, --assemble)
  and the phases (`md_phases`: the file and its imports, --dump, the lexer,
  the parser and the library checks, the semantic pass, the code
  generator, --check) -- with every error report: file, line and column,
  the message, the name, the line and its carets, the hint, the exit code.
  It calls the Kron functions behind the lexer's, the parser's, the
  semantic pass's and the code generator's doors directly. Its messages are
  Kron texts, made from main.asm's db lines byte for byte. main.asm calls
  the two and keeps the rest of main, the buffers (mn_addr) and the calls
  into Windows. The same output and exit codes as before for 49 command
  lines, for every program of the suite on every target, for the 44
  programs that must be refused and for errors of the lexer, the parser,
  the imports, the library checks and the code generator made on purpose.
- 10d-2 (03-11-2026): `main_out.kr` has the rest of main -- `mx_main`
  (the banner, md_start, md_phases, the output), every output (an .exe or
  a .dll, a Linux executable or .so, ARM64 through xarm and karm, macOS and
  iOS through the Mach-O writer, with a framework's install name, a .wasm
  with its page, the .asm with -S), --assemble (kasm into a .kbin, an .exe
  with --pe, a .krn with --krn; karm for ARM64), the errors of kasm, karm,
  xarm, xwasm and the Mach-O writer, the import pass's door
  (`expand_imports`) and `ew_set_layout`. It calls the Kron functions
  behind the doors directly (kasm, karm, the writers, the code generator,
  the preprocessor); only xarm and xwasm are called through their doors,
  which hold xarm's state. main.asm is down to 533 lines: main's entry
  (the console's handle, then mx_main), the buffers and flags (`mn_addr`),
  the texts the ELF and web writers read, two doors called from assembly
  (`lmap_lookup`, `build_bin_name`) and the calls into Windows. The copy of
  the resolved imports main kept (imp_names, imp_count) is gone: nothing
  read it since main_io.kr reads imports.kr's list. The line map is copied
  without the zero byte the old copy wrote past the end of each table (with
  128 runs, the last fell on lmap_count). The same output, files and exit
  codes as before for every program of the suite on every target, the 49
  command lines, 36 more (--assemble with --pe, --krn, -S and ARM64,
  kasm's and karm's errors, no _start, a file missing, an output that
  cannot be written, -S for ARM64, macOS and the web, libraries for every
  system, frameworks for macOS and iOS), and the programs that must be
  refused.
- The `_kr.asm` files are no longer kept (03-11-2026, Gerson: "why do we
  keep adding .asm if the goal is to remove assembly"). They are not
  sources: `kronc --module` makes each from its `.kr`, as an object file is
  made. BUILD.bat and BOOTSTRAP.bat now make them first with the compiler
  they start from (the seed, the installed kronc.exe), then again with each
  compiler they build, so the repository holds the parts in Kron and the
  assembly still written by hand, nothing made from them. A seed must
  therefore compile the current `.kr` files; one that cannot is replaced
  by SEED.bat from a compiler that can, as before.
- Piece 11, the doors go (03-11-2026). With main in Kron nothing written
  by hand called the parts any more, so the bridge went, as piece 10 was
  meant to end:
  - `runtime/runtime.asm` and `linker/linker.asm` were dead code: nothing
    called them (the runtime a program gets is written by the code
    generator, and the writers are the linker). They were never ported;
    they are gone.
  - The doors of the lexer, the parser, the semantic pass, the code
    generator, kasm, karm, xarm, xwasm and the KRN, PE, ELF and Mach-O
    writers are gone. Each Kron part calls the others by their own names
    (ksk_code, kc_label, cgk_export_name...), not through the old ones.
  - What the doors held moved into Kron: the PE writer's three flags and
    the Mach-O writer's three (`pw_set_flags`, `mw_set_flags`, which
    main_out.kr calls), the ELF writer's header size and base, its tables
    (the loader's names, the section names) as texts, xarm's state block
    (`xa_state`), the shims as `xarm_tails.kr` (the same bytes, one text
    each), the page beside a .wasm, `cg_lmap` and `cg_float_bits` in
    codegen.kr (an f64 stored into an f32 field rounds it as cvtsd2ss
    did), the parser's tables for the code generator (`cg_parser_q` in
    parser.kr). The code generator's switches (cg_debug, cg_as_module,
    cg_mod_tag, dbg_which) are main.asm's buffers now.
  - main.asm, 380 lines, is the only assembly written by hand: main's
    entry, the buffers and flags (`mn_addr`), the host's script beside a
    .wasm (`include/web_host.inc`) and the calls into Windows.
  - The compiler is 10 KB smaller; it writes the same files, messages and
    exit codes as before for every program of the suite on every target,
    the command lines and the assembler's own tests.
- Piece 12, 100% Kron (03-11-2026, Gerson: "te dije 100% kron"). The
  compiler is a Kron program, built as any other:
  `kronc kron.kr -o kronc.exe`.
  - `kron.kr` has `main` (the console's handle, then `mx_main`) and brings
    in every part: `kron_front.kr` (main_os, main_buf, the lexer, the
    parser, the semantic pass, the code generator, the import pass, the
    preprocessor, the driver) and `kron_back.kr` (kasm, karm, xarm and its
    shims, xwasm, the writers, web_host). Two files because one file
    imports 16 at most.
  - `main_os.kr` is what main.asm did with Windows: GetStdHandle,
    WriteFile, ReadFile, CreateFileA, CloseHandle, GetCommandLineA, in the
    same order, through `extern "kernel32.dll"`, which puts the fifth
    argument and the ones after it on the stack. `main_buf.kr` holds the
    buffers and flags and `mn_addr`.
  - `web_host.kr` is kron_web.js as one text; `web/make_host.kr` writes it
    (it wrote include/web_host.inc).
  - In one program the parts share one name space: the constants several
    of them repeated are in `include/main_defs.kr` (the numbers of
    mn_addr, the targets) and `include/xa_defs.kr` (xarm's state and
    operand records, which xwasm reads). parser.kr and codegen.kr import
    their files by their folder (`parser/parser_state.kr`), as kron.kr
    sees them. The `extern "kronc"` blocks stay: in a program a function
    defined in it is called directly, as Kron calls.
  - Gone: main.asm, kron_all.asm, KRONPARTS.bat, the NAME_kr.asm files,
    include/kron_types.inc, include/win64_api.inc, include/web_host.inc,
    and kasmdiff.asm, RAALLOC.ps1 and RATRACE.ps1, which served the
    assembly. BUILD.bat and BOOTSTRAP.bat compile kron.kr three times.
  - The compiler built this way compiles itself to the same file (the
    fixpoint holds from its first generation), and writes the same files,
    messages and exit codes as the one before for every program of the
    suite on every target, the command lines, the assembler's tests and
    the programs that must be refused. It builds itself in about three
    seconds.
- The repository without the assembly (04-11-2026, Gerson: GitHub still
  showed 82% assembly). What was left was not the compiler: files made by
  it and by old tools, kept by mistake. Gone: every `NAME_kr.asm` and
  `.fused.asm`, `ref_asm/` (COMPAREASM.ps1 makes it again with -Capture),
  `tests/self/` and `tests/diffgen/` (the last checks of the assembly
  compiler against NASM), `tests/pe/` (a test run's output),
  `kernel_demo.asm` and `kernel_program.asm` (what `--bare` and
  BUILDOS.bat write), `test_math_jasm.asm`, `test_rawwarn.asm`, `zz_t2.asm`.
  What stays is assembly on purpose, and none of it is the compiler: the
  inputs kasm and karm are tested with (`kasm*.asm`, `test_scope.asm`,
  `test_kasmfix.asm`, `arm_*.s`) and the boot code of the bare-metal demo
  (`mbr.asm`, 16-bit real mode, `boot.asm`, `kernel.asm`), which no
  compiler writes. `.gitattributes` keeps them out of GitHub's count of
  languages, and `.gitignore` keeps what the build and the tests make out
  of the repository. GitHub does not know Kron, so it counts no `.kr`
  file: the bar shows the rest (the web host in JavaScript, the scripts).

## Texts lent to a call (20-10-2026, Gerson: found while writing an engine in Kron)

A text the compiler makes for the program leaked at every call: a `"..."`
given to a parameter declared `text` became a new text each time, and each
`+` that joins texts left one nobody held, nor could free (`a + b + c` left
two). An engine drawing `"$" + n` every frame took one text per frame.

- **What changes.** A text the compiler makes -- the result of a `+` that
  joins texts, or a `"..."` going to a `text` parameter -- is *lent* to a
  function that only reads that parameter: the literal goes as it is (every
  reading function of std_text takes a `"..."` too), and the joined text is
  freed as soon as the call returns. Given to a function that keeps it --
  stores it, returns it, changes it, hands it to the system -- it is given,
  as before, and belongs to whoever keeps it. A joined text that is printed
  or compared is freed there; in `a + b + c` the text of `a + b` is the one
  `c` is added to, so the chain makes one text.
- **Who only reads.** The compiler works it out for every function of the
  program (`codegen/cg_lend.kr`), following the values: each expression
  carries the parameters its value may be or point into; what reaches a
  place that keeps it -- a global, a field, an element, memory, an argument
  the callee keeps, the system -- makes the parameter kept; a return makes
  it a view (its result points into it, like `text_cstr`). Reading the
  bytes through `text_cstr` in `raw`, comparing, measuring, printing,
  passing on to a reader are reads. Every token of the body that writes a
  parameter's name has to be one the walk understood, or the parameter is
  kept; a body with `asm` or a fn value inside keeps them all. Calls go
  round in circles: the answers start at "reads" and come down, pass after
  pass, until nothing changes. std_text, std_map and std_heap, which reach
  texts through the handle table, are described by a table in the same
  file. std_ui reads through `text_view` (std_text, new), so a
  `ui_label(x, y, "Score " + n)` is freed too.
- **Why not freeing at the end of the statement**, or a counted text: a
  function that keeps its argument (`list_add(names, "a" + i)`, a field
  given a parameter) would be left with a freed text. Lending only where
  the function provably reads costs nothing at run time and changes nothing
  a program can see but its memory.
- **Measured**: 20000 rounds of eleven such calls needed 260008 texts and
  now need 5 (`test_textlend`). The compiler's own parts do not change.

## Texts a local owns (20-10-2026, Gerson: found in the engine)

`var t: text = "literal"` inside a loop made a new text every round and
none was ever freed: 200,000 rounds, about 14 MB. The same with
`var t: text = "a" + n`, `text_from_int(n)`, `s = s + piece` -- every
text a local was given stayed until the program ended, unless the program
called `text_free` itself.

- **What changes.** A text local given a text the compiler makes -- a
  `"..."`, a `+` that joins texts, a new text of std_text (`text`,
  `text_new`, `text_from_int`, `text_from_real`, `text_char`,
  `text_from_bytes`, `text_part`, `text_upper`, `text_lower`, `text_trim`,
  `text_replace`, `text_repeat`, `text_join`) -- *owns* it when the
  function only reads the local, changes it in place (`text_add`,
  `text_add_int`, `text_add_real`, `text_add_char`, `text_clear`,
  `text_set_at`) or passes it to functions that only read. Such a local:
  - written once, with a `"..."`, and never changed: the `"..."` is used
    as it is and no text is made (every reader of std_text takes one);
  - otherwise: a slot of the frame holds the text it owns, 0 at the start.
    Each write -- a declaration in a loop is a write each round -- frees
    the text it owned before, after the new value is made (so `s = s + x`
    reads the old one first), and the function's return frees the last.
    Results in rax, rdx, r8, r9 and xmm0 are kept around those frees.
- **Who only reads.** The walk of `codegen/cg_lend.kr` that decides which
  parameters a function reads, with a bit for each text local too. A
  local whose value reaches a place that keeps it -- a global, a field,
  a list, memory, an argument the callee keeps, the result, another name
  (`var u = t`, or a pointer from `text_cstr` kept in a local) -- keeps
  its texts, as before; so does one written as itself (`t = t`,
  `t = text_add(t, x)`), one whose address is taken, one named anywhere the
  walk did not read, and every local of a function with `asm` or a fn
  value. A program that frees its own texts (`text_free(t)`) is
  untouched: `text_free` keeps what it is given, so `t` is not owned.
- **text_drop(t)** (std_text, new): `text_free` that takes 0 for nothing,
  for the frees the compiler writes.
- **Measured**: the loop above takes no text for a `"literal"` and two
  for `"a" + n` or `text_from_int(n)`, where it took 200,000. A text is
  still alive while its function runs: a recursion 30 deep holds 31.
  Test: `test_textown`.

## A real where an integer goes is an error (01-11-2026, Gerson, on Claude's advice: found in the engine)

- This changes the rule of 20-10-2026 (below), which truncated a real given
  to an integer without a word. In the engine `list_set(l, i, -1.0)` -- the
  integer version, where `list_set_real` was meant -- put -1 into a list of
  reals, which read back as a NaN; 2.5 went in as 2, read back as almost 0.
  Nothing said so.
- Now a real given to an integer parameter (of a function of the program or
  of an `extern`), or returned from a function that returns an integer
  (one result or several), is a compile error at the real, with a hint:
  `x as i64` when the cut is meant, the `_real` functions for lists. An
  integer into a real is still converted; `var n: i64 = x * 2` and the other
  stores into an integer still truncate, as before.
- Measured before the change: the compiler (bootstrap g1 = g2 = g3) and
  every `std_*` module have no such case; of the 121 programs of
  RUNTESTS.bat only `test_realint` and `test_fmix` had one, on purpose.
  They say `as i64` now and print what they printed. Tests:
  `test_realarg_bad`, `test_realret_bad`.
- A struct as one of several results (`fn f() -> (Vec4, i64)`) arrived as
  its address: the results go in registers and a struct does not fit
  them, so `a.x`, `a.y` ... all read the address. It is an error now, at
  the `return`: return the struct alone, or fill a `ptr<Vec4>`. Carrying a
  struct among several results is not done yet. Test:
  `test_multistruct_bad`.
- std_gpu: making a mesh, shader, texture or target while a frame or a
  target is begun broke the program (on Vulkan it restarted the command
  buffer the frame was filling). It is an error with a hint now.

- `var l: i64 = body(3 as f64)` made `l` a real: the type after `as`
  was left behind for the declaration to take, so `"l=" + l` gave
  `l=7.0` and `take(l)` was refused as a real. A cast now puts back what
  the declaration parsed; a declaration with no type still takes the real
  of a cast. Found in the engine. Test: `test_castdecl`.

## Ogg Vorbis in Kron (01-11-2026, Gerson: the library the engine needs)

- `std_ogg.kr` reads the Ogg container: the first logical stream, its
  packets joined across pages, the granule of each page. `std_vorbis.kr`
  decodes Vorbis I as its specification gives it -- codebooks, floor 1,
  residues 0, 1 and 2, coupling, the inverse MDCT through a complex FFT
  of the block's size, the windows and their overlap -- up to 8 channels
  and blocks of 8192. Floor 0 (no encoder has written it in twenty
  years) is refused with a message. `audio_load_ogg(path)` gives a sound
  of std_audio, mixed to stereo by Vorbis's channel order.
- Checked before delivery: a reference decoder written from the
  specification first (outside Kron, for checking only), then the Kron
  one against ffmpeg on five files (a sine; clicks over noise, short
  blocks among long; mono at 22050; a chirp at the highest quality; 5.1):
  every sample within 6e-7, the precision it is printed with. The floor's
  256-step table is the specification's own, as libvorbis has it; a
  geometric series in its place was off by 1.6e-4.
- One file is open at a time; the decoder's tables are about 15 MB of
  globals. Streaming a sound while it plays (std_audio taking frames as
  it needs them) is not done yet: `vorbis_next` gives a packet at a time
  for a program to do it. Tests: `test_ogg`, `test_vorbis`.

## The engine's library list, first part (01-11-2026, Gerson: as many as can be done at once)

- UDP in std_net: `net_udp_open`, `net_udp_send` to an address, `net_udp_recv`
  with the sender in `net_from_ip` / `net_from_port`, `net_udp_broadcast`,
  and `net_wait(sock, ms)` (poll / WSAPoll) for TCP and UDP alike. On
  Windows a datagram too large for the buffer gives its first bytes, as on
  Linux, and the WSAECONNRESET an earlier datagram to a closed port leaves
  behind is passed over. Test: `test_udp` (Linux, and the Windows build
  under Wine).
- Instanced drawing: KSL takes `instance name: T;` after the `in` inputs;
  the translators give them the next locations as before, and the Vulkan
  pipeline reads them from a second buffer once an instance.
  `gpu_instances(max, floats)`, `gpu_instance_put`, `gpu_instance_list`,
  `gpu_draw_instanced(prog, mesh, tex, ib, count)`. The buffers are
  host-visible, written outside a frame. Vulkan only, for now. Test:
  `gpu_inst`, with the validation layer.
- std_task: `task_for(n, job)` spreads job(i) over cpu_count() threads in
  chunks, this thread among them, and returns when all are done. Threads
  are made for each call, not kept waiting (a waiting pool keeps cores
  busy). Lock 17 is its own. Measured: 1.9 times as fast on two cores.
  Test: `test_task`.
- std_audio: `audio_set_pitch`, `audio_set_lowpass` (one pole) a voice at
  a time, `audio_echo` on everything; `audio_synth` (sine, square, saw,
  triangle, noise, with attack and release); `audio_listener`,
  `audio_set_position`, `audio_set_distance` (inverse distance to silence
  at far, the side from the listener's right); streams
  (`audio_stream_new/write/room/end/play`), and `audio_open_silent` /
  `audio_render` to mix without a device. A voice at pitch 1 with no
  filter mixes as before, sample for sample. std_vorbis:
  `audio_stream_ogg(path, volume, loop)`, half a second ahead; each frame's
  place in the file is worked out from the start, not added up (an added
  step drifted 0.15 frames a second). Test: `test_audiofx`, 22 checks.
- Not in this part: multitouch, video and XR (no device here to see them
  work), compute shaders (a new stage in KSL and its three translators),
  and MP3.

## std_gpu: render targets, mipmaps and BC1 (27-10-2026, Gerson)

- `gpu_target(w, h)`, `gpu_begin_target` / `gpu_end_target`,
  `gpu_target_texture`, `gpu_target_depth` (shadow maps): each target pass
  is its own job, waited for, before the frame. `gpu_texture` makes every
  mip level on the card (blits). `gpu_texture_bc1(img)`: BC1 encoded on the
  CPU, its mip levels box-filtered on the CPU, on a card with BC.
- Vulkan only, for now: Metal and WebGPU fail with a message. Verified with
  Mesa's software Vulkan and the Khronos validation layer (no messages);
  `gpu_target` also on Gerson's RTX 3060 (GPUTESTS.bat). Tests:
  `gpu_target`, `gpu_mip`, `gpu_bc`.

## Fixed 20-10-2026

- A comparison of reals used as a value -- `return a < b`, `f(x == 1.0)`,
  `var r: bool = x > y`, `a < b && c > d` -- gave the left operand
  truncated, not a bool: `lt(3.0, 2.0)` returned 3. The code generator took
  a comparison with a real on either side for a real, and never compared;
  in an `if` it went another way and was right. Test: `test_fcmpval`.
- The same mistake, everywhere a value goes: a real given to an integer
  kept the bits of the real (`var n: i64 = x * 2`, an element, a field, a
  struct literal), a real passed to an `i64` parameter went in a register
  the function does not read, and an integer passed to an `f64` parameter
  left it what was there before (`fsqrt(2)`); `var q = 2.5;` was not a
  real; a real global given `3` held 5e-324, an integer global given 7.9
  the bits of 7.9. A real into an integer is now truncated towards zero, as
  `return` and `as i64` always did; an integer into a real is converted; an
  argument goes as its parameter says; `var x = value` with no type takes
  the real. std_stats' `st_percentile` gave `lo = ffloor(pos)` whatever
  ffloor left in rax -- right only by chance. Test: `test_realint`.
- `x % y` of reals gave x; it is the remainder now, with the sign of x
  (x - trunc(x / y) * y). `&`, `|`, `^`, `~`, `<<`, `>>` given a real gave
  it back unchanged; they are an error at the real now. Tests:
  `test_realint`, `test_realbits_bad`.
- std_exp, std_stats, std_vec3, std_random and std_ml did not compile
  imported alone: they used std_math, std_exp or std_stats (st_x, st_y)
  without importing them. Each imports what it uses now; every
  `std_*.kr` builds alone. Test: `test_random_alone`.
- A function named like a register of the processor (`r8`, `rax`) was
  called as the register -- `call r8` jumped to whatever r8 held -- and
  `eax`, `cl` or `xmm9` stopped the assembler with no reason given. It is
  an error at the name now. Test: `test_regname_bad`.

## Fixed 19-10-2026

- A global or a constant given a hexadecimal number with an E among its
  digits (`const M: i64 = 0x1E;`) was written as a real -- `0x1.0E` --
  which the assembler read as 0, without a word; a global given `true` or
  `false` stopped the compiler. Found while the code generator in Kron was
  being built: its own constant 0x464E56 came out as 0. Test:
  `test_gconst`.

- A function's parameter after a `ptr<T>` one -- and the parameters of
  the functions after it, up to the next `var` -- kept
  the pointer's element width: `x + 1` on an `i64` there added 8. Each
  parameter's type now sets its own width. Found while the parser in Kron
  was being checked: it made the names it needs for `list` and `slice`
  calls one letter long. Test: `test_ptrparam`.
- `var x = e;` with no type kept a stray register in the tree node where
  the type goes; nothing read it, but it was not the same twice. It is 0.
- A function of more than about 250 statements, with anything declared
  after it, crashed the compiler in the semantic pass: each statement
  opens a block there, past 255 open at once the table of blocks emptied,
  and the next name declared read far outside it. Test: `test_longfn`.
- The VS Code extension (0.6.3): a `'` closed itself and `'a'` was
  coloured as a character, though Kron has no `'`; a new line was not
  indented after a `{` followed by a comment with `'` or `"` in it, was
  indented after a `{` inside a comment or a text, and not after a `[` or
  `(` left open at the end of a line; `1e5` and `2.5e-1` were not coloured
  as numbers, and a hex number with `_` was, which Kron does not read. The
  compiler is found with no path written in: the open folder, the folders
  above the file being built, the repository the extension is installed
  from (it lives in `kron-vscode/kron-lang` under the repository's root),
  then `kron.compilerPath`, `kronc` on PATH by default; a `kronc` missing
  from PATH now says so instead of failing without a word.

- A global array given values (`var t: [i64; 4] = [1, 2, 3, 4];`) started
  at zero: the values were dropped without a word. They are data now, at
  the width of the elements, the rest zero; a value that has to be
  computed is an error.
- kasm: `resb`/`resq` outside `.bss` reserved the space in `.bss` while
  the label stayed where it was; they are zeros in place now, as in NASM.
  A real with an exponent and no point (`1e5`) was read as 1.
- An internal error of the code generator (its output buffer full, or a
  function with too many locals) was taken for success, and the truncated
  program went on to be assembled. A first fix the same morning did not
  hold: the error came back as a negative number in 32 bits, which the
  64-bit test in main read as positive. It is negative in 64 bits now,
  and a function with more than 1024 locals is reported at the name that
  did not fit, with its line.

## Fixed 13 to 18-10-2026

- Windows: `__main_exit` called `ExitProcess` with the stack misaligned:
  the process could fault while it ended (exit code 5 under Wine).
- A program with several `acquire_domain` lines reported every line below
  the second one early (traces, errors, the debugger): each later directive
  now starts a new run of the line map. A file named twice in the map keeps
  one name, so it has one number.
- The lexer's errors were not seen: a program too big for the token table
  came out as "unexpected end of file". The table is now 8 MB (349 000
  tokens) and the error says what happened.
- xwasm: a program with an `export` did not build for the web.
- std_gpu chose the graphics card's memory with `f & want == want`, which
  Kron reads as C does, `f & (want == want)`: on lavapipe every memory can
  be mapped and it went unseen; on an RTX 3060 the game asked to map memory
  only the card can see (vkMapMemory -5). Parenthesised, and a failed map
  now fails the call instead of copying to address 0.
- Windows commits a stack a page at a time behind a guard page; a function
  with a frame bigger than a page (std_gpu's vk_module: 512 KB) stored far
  below it and the process died without a word -- on the RTX 3060 the
  first shader. Frames over 4 KB now touch their pages from the top down
  (a store of rbp per page, before anything in the frame has a value), and
  executables reserve 8 MB of stack instead of 1. GPUTESTS.bat took the
  crash for a pass ("if errorlevel 1" does not see negative codes): it
  checks the exit code exactly now.
- kasm accepts two global labels of the same name without a word; a
  debugger label met one of karm's. Names are now checked across modules
  before a delivery.

## Known limits, still to fix
- Limits of the program (raised 2026-10-27 and 2026-12-24, all of them in the
  manual, 23): the source with its imports is
  at most 64 MB (`SRC_BUFFER_SIZE`), the generated code 64 MB
  (`CODE_BUFFER_SIZE`), the token table 64 MB (`TOKEN_BUFFER_SIZE`, which is
  2796202 tokens: a dense program hits it first, at about 2.8 M tokens) and
  the AST 256 MB (`AST_BUFFER_SIZE`). Past each one the compiler stops with a
  message that names the limit; a source file longer than 64 MB is refused
  with "the source file is longer than 64 MB" (it was cut in silence before).
  At most 8192 functions per program (`CG_MAX_FUNCS`), with an error of its
  own.
- Expansion of imports, moved to Kron (imports.kr): the same text, the same
  line map and the same error codes as the assembly it replaces, checked on
  the 812 corpus files and on error cases (missing module, cycle, too deep,
  too many, errors in an imported module, --debug, CRLF, empty module). Two
  intended changes: a module longer than 4 MB is an error (code 6) where the
  old code read 4 MB and went on in silence, and so is a text longer than
  4 MB (code 5), where the old code wrote past its buffer. Code 4 is a line
  map past 128 runs.

- Text arguments are checked as handles, or as addresses between 64 KB and
  2^47: any other integer passed where a text is expected could still be
  read as one.
- The extern table still drops names past 512 without an error.
- `%` of reals is x - trunc(x / y) * y: exact while the quotient is small,
  not to the last bit as C's fmod for a quotient past 2^52.
- A text the compiler makes is lent only to a function that reads it
  where the compiler can see it: one given to a function that hands it to
  the system (a path joined for std_file, std_os, std_image) is still given
  and stays, as is the text a function returns (`say(text_upper(x))`),
  which is the caller's to free.
- A text local owns its text only when every use is one the compiler can
  follow (see "Texts a local owns"); a text given to a struct, a list, a
  global or another local is the program's to free, as before. The text a
  local owns lives until the local is written again or the function
  returns, not until the end of its block.
- kasm: a `%define` that stands for a memory operand (`%define SLOT
  [rbp - 24]`, then `mov SLOT, rax`) is not accepted; written out, the
  same line is.
- The preprocessor skips an `%include` of a file that does not exist,
  without a word: a part missing from its place builds a compiler that
  imports its functions from kernel32, and Windows refuses to start it
  (0xC0000139). Found when the files of part 5 landed elsewhere.
- Linux threads: a 1 MB stack each, with the fail block at its bottom --
  deep recursion inside a thread would overwrite it before the system
  notices. Waiting for the same thread twice crashes on Linux (its stack is
  released by the first wait); on Windows it is harmless.

- `failed();` alone is not a statement: `if failed() { }`.
- The web target runs about one and a half to three times slower than
  native code.
- macOS: tested in emulation only until MACTESTS.sh runs on a Mac; the
  Metal backend of std_gpu and the AudioQueue sound have not run on one yet.
- Not run on real hardware here: XInput and waveOut on Windows, AAudio on
  Android, the Vulkan backend on Windows (GPUTESTS.bat is for that).
- The debugger follows the main thread only, cannot pause a running
  program from outside, and builds for Windows and Linux x86-64.

- The `--dump` option writes nothing.
- `jup_` prefixes on internal symbols.

## Large memory (std_arena, 26-10-2026)

- **Each arena gets its own memory from the system.** `arena_new(words)` asks
  VirtualAlloc (Windows) or mmap (Linux) for the bytes, whole pages, zeroed.
  The 64 MB pool in `.bss` is gone: an arena can hold 80 MB, 1 GB or whatever
  the system gives, and several big arenas can live at once. `arena_free` still
  keeps the memory for new slices.
- **Limits**: an arena holds at most 4294967295 i64 (32 GB), because a slice's
  offset has 32 bits. Asking for more fails with "arena too big". Still 256
  arenas at once.
- **Slices unchanged** for programs: the same three fields (offset, arena,
  generation), the same `slice_get` / `slice_set` / `slice_len` checks, the
  same `v[i]` lowering. The offset is now inside the arena, not inside a
  global pool.
- **Two holes closed on the way**: an index to an arena that was never made
  now fails ("no such arena") instead of reading the pool at a wrong place; a
  header beyond what was handed out fails ("no such slice") instead of reading
  whatever memory is there; and `arena_slice` tests `n` against the room left
  in a form that cannot overflow (a size near 2^63 used to pass the test).
- Raw access stays inside `std_arena.kr` (the library), as in `std_heap.kr`.
  Programs see no address.
- Tests: `test_arena_big` (an 80 MB slice in a 128 MB arena, a second 256 MB
  arena, a failing `arena_new(4294967296)` seen through `failed()`). The older
  `test_arena_lib`, `test_slice`, `test_simd4` and `test_arenatok` give the same
  output as before.
- Not done here: the generation field has 23 bits, so an arena freed more than
  about 8 million times stops giving usable slices: every use fails. Nothing
  unsafe happens, the old pool had the same limit. Positioned
  read (`loadfile` reads whole files), AVX, `exp`/`sqrt` and low-precision
  numbers stay pending, as in the table above.

## Found writing the engine (04-11-2026, Gerson)

- A call of seven or more arguments with another call among them lost
  eight bytes of stack a stack argument, every time it ran: the count of
  stack arguments was one global, and the call among the arguments set it
  for its own. The outer call now counts its own after its arguments.
  `s7.kr` fell with code 127; test: `test_args7`.
- `s.items[i]` on a field that is a list, a map or a slice: the parser
  skipped the brackets after a field, so the read gave the list itself and
  `s.items[i] = v` replaced the list with v. A struct's fields of those
  types are noted when the struct is read, and `s.items[i]` is the call
  `v[i]` is (`list_get`, `list_set`...). Brackets after another field are
  an error now, not skipped. Tests: `test_listfield`, `test_fieldindex_bad`.
- `task_for` in a program with hooks (functions kept as values): the
  thread check took any call through a function value as able to reach
  every function whose address is taken, so std_shader's globals, reached
  from the engine's hooks, counted as touched by a thread. A call through a
  function value now reaches only the functions used as values with the
  same shape (as many arguments, reals where it has reals); a call to an
  address (`call p(...)`, `c_call`) still reaches them all. A hook with the
  job's shape -- one integer -- still counts, as it could be the job. Test:
  `test_taskhooks`.
- std_net: `net_udp_open_shared` / `net_udp_open_shared_on` set
  SO_REUSEADDR before the bind, so several sockets take one port;
  `net_udp_try_recv` gives a datagram if one is there and -1 at once if
  not; `net_nonblocking(sock, on)` (ioctlsocket FIONBIO on Windows, fcntl
  O_NONBLOCK on Linux). Test: `test_udp_shared`.

## The engine's library, items 5 to 7 (04-11-2026)

- Sound: buses (submixes) 1..7 mix into the master; each has its volume, a
  low-pass, an echo and a Freeverb reverb (8 combs and 4 all-passes a side,
  tuned for the device's rate). `audio_seek`/`audio_position` work on loaded
  sounds and streams; a library that streams adds a seek hook
  (`au_add_seekhook`, two at most) as it adds a refill hook (four at most).
  `audio_hrtf(1)`: a voice in space reaches each ear at its own time
  (Woodworth's delay), the far ear through the head's shadow (a low-pass)
  and quieter -- no measured HRTF tables.
- Ogg: decoder contexts, so `vorbis_open` and four streams decode at once.
- MP3: a port of minimp3 (CC0), Layer III only, in Kron (std_mp3.kr). Its
  tables are text parsed once. It matches minimp3 within one step; gapless
  from the Xing/Info frame and the encoder's delay and padding.
- Video: a port of pl_mpeg (MIT): MPEG-1 video, MP2 sound, the program
  stream (std_video.kr). MPEG-1 because it is a decoder small enough to be
  Kron and has no patents; the pictures match pl_mpeg's byte for byte. The
  file is read whole; one film at a time.
- GPU: instance buffers are freed with `gpu_instances_free`; instances and
  render targets work on WebGPU and Metal too. A target's depth is copied
  after its pass into a texture of floats (r32float, or r16float where the
  card cannot filter 32-bit floats; R32Float on Metal), read as Vulkan reads
  its D32 depth. WebGPU was checked against Vulkan (lavapipe) by replaying
  the page's messages in Chromium (SwiftShader): the same pixels. Metal is
  written to its documentation and compiled, not run here.
- Compute shaders: KSL `buffer name: T;` (float, vec2, vec4) and
  `compute { }`, with `index` and `count`; 64 runs a group. The buffers
  are instance buffers, so what a compute shader writes is drawn as
  instances directly. SPIR-V 1.0 (storage buffers as BufferBlock), WGSL
  and MSL; `gpu_run` waits for the card (Vulkan, Metal) or goes before the
  next frame (WebGPU, which cannot read a buffer back).
- Touches: `window_touches` and the rest, up to 10 fingers, from
  WM_POINTER (Windows 8+), the page's touch events, Android's pointers and
  the iOS host's `kron_app_touch_id`. The first finger still moves the
  mouse. X11 has none yet (it would need XInput2).
- XR is not written: OpenXR and WebXR need a headset to be tested against.

## Fixed 08-11-2026

- A function returning a real that failed -- a `fail`, or a bounds check
  in it -- gave its caller whatever was last in xmm0, not 0.0: only rax was
  cleared. Both ways out now clear xmm0 too when the function returns a
  real. Found writing KRON_FOR_AI.md; test: `test_failreal`.
- Two modules with a global of the same name stop the build at the
  assembler (kasm) instead of saying which name it is: still to fix. Until
  then each module's globals carry a prefix of their own.
- The manual sorted a list of texts with `list_sort`, which orders the
  numbers it holds (a text's handle): the example and the table now say
  `text_sort`. Making `list_sort` of a `list<text>` call `text_sort` is
  still to do.
- An array declared in a function without a value was not set to 0: it
  read as 0 only where the stack was fresh, as on Windows and Linux. On
  macOS main starts on a stack that already holds what ran before it, and
  `test_packed` read 243 for 0. An array's slots are now set to 0 where it
  is declared (a few stores, or a loop). Test: `test_zerolocals`.
- Metal, first run on a Mac (Apple M4): textures had no mip levels (a fine
  checkerboard drawn small came out black, not grey); they are now made
  with all their levels, which the card fills with a blit, and the sampler
  blends between levels, as on Vulkan. A drawing shader made after a
  compute shader crashed: Metal's lists of pipelines go by the program's
  number, and compute shaders did not take their place in them. Both
  found by gpu_mip and gpu_compute.

## Found writing the engine, part 2 (09-11-2026, Gerson)

- Soft keywords. Words the language keeps for one construct were reserved
  everywhere: `ring`, `power`, `kernel` (the system model's modules),
  `outb`, `trunc`, `ticks` (built-ins written as calls), `shared`, `in`,
  `hint`, `slice`, `stream`, `loop`, `from`, `new`... Before parsing, each
  such token that does not stand where its construct starts becomes a
  name (par_soften in parser.kr): a module word only at file level,
  before a name or `{`; a built-in only before `(`, and not when the
  program defines a function of that name; `shared` only before `var`;
  `in` only in `for x in`; `hint` only between a fail's two texts; and so
  on. `ring` used as a name also no longer starts a module that swallowed
  the lines after it, which is why its error was reported lines away.
  Test: `test_softnames`.
- Six results: a function gives up to six (it was four). The fifth and
  sixth come back in r10 and r11; a result's type takes four bits of the
  description, 12 meaning a real. Test: `test_results6`.
- `call p(args)` in code that runs in a thread made every function whose
  address is taken thread code. It now reaches only those that take as
  many arguments, reals in the same places, as `call` through a fn value
  already did. `c_call` (C code, which may call back anything) still
  reaches them all. Test: `test_callshape`.
- Returning an array of the function's own frame gave its address, read
  after the frame was gone (a wrong value, silently). It is an error now,
  with the way out in its hint. Test: `test_arrret_bad`.
- A job of task_for that wrote files did not compile in a program with
  sound: the job is a call through a value of one integer, and std_audio's
  refill hooks (vs_fill, ms_fill...) take one integer, so they counted as
  code the job could run, and they touch the mixer's globals. Now the
  compiler follows where a function's value goes: a function whose value
  only goes, as it is, to parameters that are only stored in globals that
  are not shared can never be called from a thread (no thread may read
  those globals), so a call through a value in a thread does not reach
  it. au_add_hook keeps its hook in such a global. A value that goes
  anywhere else -- a shared global, a field, a list, a parameter that is
  called or passed on -- still counts. Test: `test_jobfile`.
- A call with fewer (or more) arguments than the function declares
  compiled, the missing ones being whatever their registers held. It is
  an error now. Test: `test_argcount_bad`.

## What a renderer is built from (10-11-2026, Gerson)

The engine writes deferred lighting, light that bounces (a Lumen of its
own) and geometry culled on the card (a Nanite of its own) in Kron. The
standard library gives it the pieces those need, on Vulkan, Metal and
WebGPU alike, and nothing of the techniques themselves.

- Targets of several colours and of 16-bit floats: `gpu_target_ex(w, h,
  colors, hdr)`, its colours `gpu_target_texture_at(t, k)`, then its depth
  (the texture numbers run on). A shader writes `color` .. `color3`; one
  made after `gpu_hdr(1)` draws into hdr targets. A pipeline is made for
  one kind of pass (how many colours, which format), so a shader belongs to
  the kind it was made for and a draw into another kind is refused with
  the reason; this keeps one pipeline a shader, as before. Kind 0, one
  colour of 8 bits, is the frame's and plain gpu_target's.
- KSL has `uint`: uniforms, buffers, values; `5u`, `uint(x)`, `float(u)`,
  `% & | ^ << >>`, comparisons, `min` and `max`. A uint and a float do not
  mix, as in the GPU languages. A uint is neither an input nor a var the
  vertex part passes on (it would need flat interpolation, which no use
  asks for yet).
- Atomics: `atomic_add`, `atomic_min`, `atomic_max` on an item of a uint
  buffer, compute only; one may stand alone as a statement. WGSL wants the
  buffer typed atomic, and then every read and write of it atomic too: the
  translation does that for a buffer any atomic touches (MSL likewise,
  with atomic_uint; SPIR-V needs nothing).
- `load(t, xy)` reads a texel unfiltered (a G-buffer, a depth);
  `sample_level(t, uv, level)` one mip level. Both in every part: the
  textures are bound for the vertex part as well. `sample` stays fragment
  only: it picks the level from the pixels around, which no other part has
  (WGSL refuses it elsewhere).
- Compute shaders read textures: `gpu_run_textures`. Vulkan: set 1, after
  the four buffers (bindings 4 to 7); WGSL group 2; MSL texture(k).
- `gpu_draw_indirect(prog, mesh, tex, ib, indices, args)`: the indices
  from a uint buffer and the counts (Vulkan's, Metal's and WebGPU's five
  uints, the same on the three) from another, both written by a compute
  shader; the program never reads them back. Instance buffers are now
  usable as index and indirect buffers on all three.
- A buffer's index past its last item reads and writes the last item: each
  buffer's length goes to the shader as a uniform (len0_ ..) and every index
  is clamped to it, in WGSL, MSL and SPIR-V alike. Before, gpu_run refused
  a count above a buffer's size, which kept `name[index]` inside but not
  any other index; now that shaders index buffers by what they computed
  (a slot from atomic_add, a triangle's corners), the clamp is what keeps
  a compute shader from writing outside its buffers, and gpu_run no longer
  asks every buffer to be as long as the count.
- A `var` without a value starts at zero in SPIR-V too (it did in WGSL and
  MSL).

Tests: `test_ksl` (the translations, without a card), `tests/gpu/gpu_mrt`
and `tests/gpu/gpu_indirect` (lavapipe and Chromium's WebGPU give the same
pixels).

## task_for and the callbacks of classes (10-11-2026, Gerson)

- task_for keeps its job in `shared var tk_job: fn(i64) -> i64`, and a
  call through a fn value in a thread was taken to reach every function of
  its shape used as a value. A game keeps dozens of callbacks of that shape
  (on_begin, on_tick...) that touch the state of their objects, so a
  program with task_for and such classes did not compile, and the engine
  wrote ke_tasks with jobs of another shape to get around it.
- Now the compiler follows where the fn value in a global or a parameter
  comes from (cg_slot_* in cg_run.kr). What is put in one is noted as the
  program is written out: an assignment, a global's first value, each
  argument of a direct call. When every way into the slot is known -- only
  functions by their names, or other such slots -- a call through it
  reaches only those functions. task_for's workers call through tk_job
  itself now (not a local copy of it), so they reach the jobs given to
  task_for and nothing else, also when the job is passed on through the
  parameters of other functions.
- A slot is taken as unknown, and the old rule (any function of the shape
  used as a value) applies, when it may hold anything else: a value from a
  field, a list, a local, a call's result or a fn written as a value; its
  address taken; one of several results; a parameter of a function that
  is itself a value, a thread's start, main, or called some way whose
  arguments were not noted; and in a module, a library or a program with
  exported functions, where callers outside are not seen.
- A fn written as a value (`fn(x: i64) -> i64 { ... }`) was never looked at
  by the thread check: what it touched was nobody's, and a call through a
  value could not reach it. A program could give task_for one that wrote a
  global that is not shared, and it compiled. It is a function of the
  check now, of its shape without its hidden record, and such a program is
  refused.
- ke_tasks stays as the engine wrote it; task_for can now take the jobs of
  a program that has class callbacks too.

Tests: `test_taskclass` (callbacks of the job's shape in a field and a list,
task_for with a named job and with a job passed through a parameter),
`test_taskclass_bad` (the job taken from a field), `test_taskclass_bad2`
(a job touching a global that is not shared), `test_tasklambda_bad`.

## From the engine's renderer (10-11-2026, Gerson)

- `gpu_draw_indirect_textures(prog, mesh, t0, t1, t2, t3, ib, indices,
  args)`: an indirect draw with four textures, so a renderer no longer
  sets std_gpu's own variables by hand. `gpu_draw_indirect` is it with one.
- `gpu_blend(2)`: added blending (one + one, colour and alpha) for the
  shaders made after, on Vulkan, Metal and WebGPU, hdr targets included.
  Lights are summed in one target pass after pass instead of two targets
  taking turns. gpu_blend refuses any other mode.
- task_for in a program with exported functions (an app on std_app): the
  following of fn values (cg_slot_*) was turned off in such a program, and
  also in a library. It is on now: an exported function's parameters are
  taken as unknown -- its callers are outside -- and nothing else changes.
  Only a module (--module), whose callers are other modules, keeps it off.
  Test: `test_taskexport`.
- A global of the same name in two modules, or twice in one file, is an
  error at the second declaration that names both modules (parser_ng.kr,
  where every token's module is known). The assembler used to refuse the
  symbol with its name cut short and no file. Tests: `test_globaldup_bad`
  (with mod_hookdup.kr), `test_globaldup2_bad`.

## What an editor and a streamed world need of the card (12-11-2026, Gerson)

From the engine's list of what std_gpu kept it from (mesh painting,
modelling, wireframe, more than four textures a draw, geometry streamed).

- Lines: `gpu_wire(1)` makes the shaders after it draw a list of lines, and
  `gpu_wire_mesh` makes the mesh of a mesh's edges (three lines a
  triangle); `gpu_line_mesh` takes lines as they are. Lines and not the
  polygon mode of Vulkan and Metal, because WebGPU has no polygon mode: the
  same picture on the three. A mesh and a shader are of one kind, lines or
  triangles, and a draw that mixes them is refused.
- Eight textures a shader (KSL's limit was four; a compute shader keeps
  four). The draw functions keep their four; `gpu_more_textures(t4 .. t7)`
  gives the rest as a setting for the draws after, so every draw function
  -- instanced, indirect -- has them without a second version of each.
- `gpu_mesh_update`, `gpu_texture_update`: new corners, new pixels, in
  place, outside a frame. A mesh's indices and a texture's size stay; the
  texture's mip levels are made again.
- `gpu_mesh_free`, `gpu_texture_free`. Numbers are not handed out again: a
  freed number stays freed, and drawing it is refused (a number given to
  another thing would turn a mistake into a wrong picture).
- Vulkan: the staging buffer of every mesh and texture made was never
  given back. It is now, which a world that streams needs.
- kron_web.js: the calls 1210 to 1213 were given to the graphics (instance
  buffers freed, targets, compute) when they were already the sound's, and
  the first of two equal cases wins: on the web audio_open reached the
  graphics and there was no sound since then. The graphics' are 1220 to
  1223 now, and the new ones 1224 to 1227.

Test: `tests/gpu/gpu_edit` (lavapipe and Chromium's WebGPU give the same
pixels); `test_ksl` has the shader of eight textures.

## Opus (13-11-2026, Gerson)

The engine's list had "no Opus". std_opus.kr decodes all of it in Kron.

- A port of the decoder of libopus 1.3.1, not a decoder written from RFC
  6716 alone: the RFC's normative part is that decoder's code, and only a
  port step by step can be held to it. Four files: std_opus_ec.kr (the
  range decoder), std_opus_celt.kr (oc_), std_opus_silk.kr (sk_),
  std_opus.kr (op_: the packet layer; opus_: what programs call).
- Everything that decides what the bits mean is integer and follows
  libopus exactly: the range decoder's final state after every packet is
  libopus's, on 23 streams made by libopus's encoder (SILK at 8, 12 and
  16 kHz, mono and stereo, 10 to 60 ms, CBR, FEC on; hybrid at SWB and FB;
  CELT from NB to FB, 2.5 to 60 ms, 6 to 510 kbit/s, frame packing codes
  0 to 3; and streams switching mode, bandwidth and rate every quarter of
  a second). SILK is integer arithmetic and comes out identical to
  libopus's sample for sample, its concealment of lost packets as well.
  CELT computes in f64 where libopus's float build computes in f32: the
  difference is far below what opus_compare allows (quality 99.8-99.9 %,
  the ideal 100). CELT's concealment is libopus's too and as good as its,
  though not the same to the last bit: it picks a pitch by comparisons of
  float sums.
- The output is 48 kHz always, as Ogg Opus asks; std_audio resamples to
  the device as for the other files. Ogg Opus: OpusHead's pre-skip and
  output gain, the last page's granule position for the end. Channel
  mapping family 0 (mono, stereo); a file of more channels is refused with
  a message. In-band FEC is read past, not used: a lost packet is
  concealed. Soft clipping as libopus's opus_decode does it, so the
  samples stay within -1 .. 1.
- Seeking a stream (audio_seek) starts the decoder 80 ms before the frame
  from the last page that ends there, as RFC 7845 asks; the frames after
  it are within 30 dB of a decode from the start (the test asks that).
- Raw packets: `opus_decoder(channels)` gives a decoder of its own, so a
  voice chat decodes each speaker apart; eleven at once. The decoders, the
  file's and four streams' share the globals and take turns: each keeps
  its state in a block of the heap (ox_use), as std_vorbis's contexts do.
- std_audio holds six refill hooks and six seek hooks now (std_vorbis,
  std_mp3, std_video and std_opus took four of each; the seek hooks were
  two, so std_video's stream could not be moved while a Vorbis and an MP3
  one were open).
- std_video's sound stream used std_vorbis's prefix (vs_): a program with
  both did not compile (a global of the same name in two modules). It is
  vds_ now. std_shader's tokenizer used std_task's (tk_): shk_ now.
- The compiler: a global variable and a function of the same name are an
  error now, at the second of the two, naming both modules. A name is
  looked up as a variable first, so a function of that name taken as a
  value was the variable's word: std_opus's hook took the name of a
  global of std_opus_celt and the program crashed in audio_render calling
  0. Found by the new check, besides: std_task's tk_next against
  std_shader's. Test: `test_fnglobal_bad`.

Test: `test_opus` (three Ogg Opus files made by libopus: the xor of every
packet's final range and the lengths are libopus's, the energies within
1e-6 of its 16-bit decode; two decoders taking turns, a lost packet,
streaming, seeking, Opus with Vorbis and MP3 streams at once).

## Training on the GPU (29-11-2026, Gerson)

The list from the AI project: what phase 1b (training a network on the
card) needs from the compiler and the standard library.

- **KSL workgroups.** `compute(x, y, z) { }` sets the workgroup (256 runs
  at most, z up to 64; 64 x 1 x 1 when not said): 256 is what WebGPU gives
  without asking for more, and every Vulkan and Metal card has it.
  `workgroup var name: [T; N];` (float, vec2, vec4, uint; 16384 bytes in
  all, WebGPU's and Vulkan's least) is shared by the runs of a workgroup;
  an index past its end is taken as its last item, as a buffer's is, so a
  shader still reaches no memory outside what it declares. `barrier();`
  is workgroupBarrier / threadgroup_barrier / OpControlBarrier (workgroup
  scope, workgroup and buffer memory). It is refused inside an `if`:
  every run of the workgroup has to reach it. The checker cannot see that
  a loop's bounds are the same for every run; they are a uniform's or a
  number's in practice.
- **The runs past the count.** A shader without a barrier skips the runs
  past `item_count` by itself, as before; one with a barrier cannot (the
  skipped runs would never reach it), so it checks where it writes. The
  test is now on the uint `item_count`, exact for any count.
- **The uints of a run.** `item` (`(workgroup's number across the grid) *
  runs a workgroup + lindex`: the same numbering for gpu_run and
  gpu_dispatch), `gid_x/y/z`, `lid_x/y/z`, `group_x/y/z`, `lindex`. They
  are found after the uniforms, so a uniform of one of those names still
  wins. `index` stays the float it was (and equals item).
- **Real loops.** `for i in a..b` with a bound that is not a plain number
  is a loop on the card, its counter a uint (OpLoopMerge; `for` in WGSL
  and MSL). With numbers it is repeated as before, its counter a float.
  `discard` is not inside a real loop.
- **16 buffers.** The Vulkan layout has 16 storage bindings (as many as the
  card allows, maxPerStageDescriptorStorageBuffers), the textures at 16 ..
  19; only the shader's own buffers and textures are written into a set.
  WebGPU asks the adapter for up to 16 (`requiredLimits`); a browser that
  gives fewer refuses a shader of more, with its own message.
- **Dispatches and batches.** Every dispatch is recorded with its own
  uniforms (a slot of 2048 bytes in one buffer) and its own descriptor
  sets, followed by a barrier for what comes after (dispatches, copies,
  draws, the program's reads). A run alone is a batch of one. A batch
  holds 1024 dispatches; inside one the program does not make, read or
  write anything on the card (refused), since its command buffer is the
  batch's. WebGPU: one encoder, one compute pass a dispatch, submitted at
  the end; Metal: one command buffer, an encoder a dispatch.
- **Counts and workgroups.** gpu_run counts up to 4294967295 items; past
  65535 workgroups the rest go in rows of y (the shaders count across the
  grid). gpu_dispatch takes up to 65535 each way.
- **Buffers in the card's memory.** `gpu_buffer` is DEVICE_LOCAL on Vulkan
  and never mapped: the program moves it through one staging buffer, 64
  MB at a time, each piece to its end. Metal keeps it shared (Apple's
  memory is the card's); the web sends it to the browser directly, with
  no copy kept here. put / get are refused on it on every system, so a
  program behaves the same everywhere. Instance buffers go up to 2^28
  floats (1 GB), card buffers to 2^30 (4 GB); a run checks each buffer
  against the card's maxStorageBufferRange and says the limit when it is
  over (`gpu_max_buffer_bytes`).
- **Failures stop.** A check of std_gpu that fails now stops the function
  that called it (a buffer that was never made, a read inside a batch);
  before, several went on with buffer 0. The check helpers of the new
  functions give 0 on a fail and their callers test it; `gpu_outside_frame`
  is tested by every function that calls it.
- **Halves (item 12).** Two 16-bit floats in a uint, `pack_half2` /
  `unpack_half2` (pack2x16float, PackHalf2x16, as_type<half2>), and the
  program's conversions in std_gpu (rounded to the nearest, ties to even).
  This needs no extension on any card, unlike f16 arithmetic and 16-bit
  storage (shaderFloat16, storageBuffer16BitAccess, WGSL's `enable f16`),
  which many cards and browsers lack; a `half` type in KSL can come on top
  later.
- **Compute without a window.** `gpu_open_compute()` makes the device
  without render pass, frame or read-back; on Vulkan it takes a queue that
  computes and draws, else one that only computes (vk_has_gfx 0: no
  textures, the barriers leave out the drawing stages). Drawing is refused
  after it. Reopening resets the compute layouts and the staging buffer
  (they belonged to the old device).
- **slice<f32>.** `arena_slice_f32(a, n)`; v[i] lowers to slice_get_f32 /
  slice_set_f32 (parser kind 7). Its header holds -(n + 1), so an i64
  access fails as an index outside, and the other way round. The arenas
  had gone back to one 64 MB pool in .bss (the 26-10-2026 change was
  lost); each arena takes its own memory from the system again, up to 32
  GB, the words above what was ever handed out still the system's zeros
  (only those below are cleared for a new slice). `test_arena_big` is
  back. `gpu_buffer_write_slice` / `gpu_buffer_read_slice` move a run of a
  slice<f32> in one block (ar_f32_span checks it and gives its address to
  std_gpu only).
- **A function defined twice in one file** is the parser's error at the
  second definition, with the file and the line (it was kasm's "label
  defined twice", with no line of the program). Test: `test_fndup_bad`.
- **Where modules are found.** After the program's folder and the name as
  written: each `-I folder` / `-Ifolder` of the command line, the folders
  of KRON_PATH (`;` between them), then the folder of kronc.exe. 16
  folders at most.
- **Not done here (item 11):** hoisting bounds checks out of loops and
  automatic SIMD are optimizations of the code generator, a delivery of
  their own: a loop has to be proved not to change the array or its index
  bounds before the check can move. Until then the built-ins `vec4_load`,
  `vec4_mul`, `vec4_sum` ... do four f32 at once by hand, and the work that matters for
  training runs on the card.

Tests: `gpu_train` (lavapipe: a 64 x 64 product in tiles, buffers in the
card's memory from arrays and a slice<f32>, 16 buffers, a batch of 200
dispatches with copies, 20 million items counted by an atomic, an item of a
buffer of 300 million floats, halves, what is refused, reopened with
gpu_open; WebGPU in Chromium: the product, the batch and the copies,
checked through the frame it draws). `test_ksl` (+11 checks),
`test_arena_big`, `test_slicef32`, `test_fndup_bad`. All the GPU tests of
before pass on lavapipe and in Chromium as they did. Metal is written and
not run here: MACTESTS shows it.

## Fast loops, halves, a headset (29-11-2026, Gerson)

The second part of the training list (item 11, f16 in KSL) and XR.

- **Bounds checks left out of counted loops** (codegen/cg_loop.kr).
  `while i < N { ... i = i + 1; }` where the statement before sets i to a
  number 0 or more, N is a number or a `const` (found by the word before
  its name: the lexer's tokens are 24 bytes, in order), the body's last
  statement is the increment and nothing else in it assigns i, declares
  it again or takes its address (nor does anything in the function: an
  address taken earlier could be written through by a call). Then a[i] in
  the body, for an array of N elements or more, cannot be outside: its
  check is not emitted. A tree of a kind the walk does not know makes it
  answer "unsafe": the check stays.
- **Two elements at a time.** A loop whose body is only `x[i] = e;`
  statements (x an array of reals, f32 or f64, local, global or a
  parameter; e made of elements at i of such arrays, real literals and
  real variables, `+ - * /`) and the increment gets, before it, a loop of
  pairs: SSE2 `addpd mulpd ...` on f64 lanes, an f32 array loaded as two
  floats and widened (`cvtps2pd`), narrowed when stored (`cvtpd2ps`). Each
  element is computed by the same f64 operations as one at a time and
  rounded the same way, so the results are the same to the bit (an f32
  loop done in f32 lanes would not be: Kron computes reals in f64). The
  pairs run while i + 2 <= n and i + 1 is inside every array of a known
  length (an unsigned compare: a negative i stops them); then the loop as
  written does the rest, including the element whose check fails, at the
  same element. Registers: xmm0 .. xmm5 (the code generator's scratch;
  xmm6 .. xmm15 hold real locals), a tree of depth 6 at most; the reals
  of the loop are made pairs once, on the stack, before it. kasm, xarm
  (karm: `fcvtl`, `fcvtn`, the `.2s` arrangement) and xwasm
  (`f64x2.promote_low_f32x4`, `f32x4.demote_f64x2_zero`) learned the two
  conversions. f32 axpy on a million elements: 371 ms -> 91 ms for 100
  passes; f64: 205 -> 114; a dot product (checks left out only): 228 ->
  185. Not done: reductions (a sum in pairs is added in another order:
  another result), loops over i + k.
- **Halves in KSL buffers.** `buffer w: half;` / `half4`: read as a float
  (a vec4), written from one. SPIR-V keeps them as 16-bit floats when std_gpu
  turned on VkPhysicalDevice16BitStorageFeatures.storageBuffer16BitAccess
  (asked through vkGetPhysicalDeviceFeatures2, StorageUniformBufferBlock16
  and SPV_KHR_16bit_storage in the module); MSL as `half`; WGSL and cards
  without it two in each uint (unpack2x16float on read; on write the
  word's other half kept with atomicAnd / atomicOr, as two runs may write
  the two halves of one word; a half4 is two words of its own). The
  shader is the same everywhere; `gpu_half_words_on(1)` forces the words
  (the test compares both). Arithmetic in f16 (shaderFloat16, `enable
  f16`) is not used: what it would save on the card is little next to the
  memory, and many cards and browsers lack it.
- **XR: std_xr.kr, OpenXR.** Kron is its own OpenXR loader: it finds the
  active runtime (XR_RUNTIME_JSON; Windows: HKLM\SOFTWARE\Khronos\
  OpenXR\1 ActiveRuntime; Linux: active_runtime.json under
  XDG_CONFIG_HOME, ~/.config, /etc/xdg), reads its library_path (relative
  to the JSON; through a link, by its bare name for the system to find),
  loads it, negotiates (xrNegotiateLoaderRuntimeInterface) and calls every
  function through xrGetInstanceProcAddr with c_call. No openxr_loader
  library in the repository or on the machine. XR_KHR_vulkan_enable:
  std_gpu makes its Vulkan instance and device with the extensions the
  runtime names (those the card lacks left out: Monado asks for fd
  semaphores lavapipe does not have), on the physical device the runtime
  gives (gpu_xr_pick, a fn value set by std_xr). Each eye is a std_gpu
  render target (its colour image now also TRANSFER_SRC) blitted into the
  swapchain image (B8G8R8A8 or R8G8B8A8 UNORM first, sRGB last), left as
  a colour attachment. One projection layer of both eyes; the session
  begun and ended as the runtime's events ask. Controllers: one action set
  (grip pose, select, menu, trigger, squeeze, haptic) suggested for the
  simple controller, Oculus Touch and Valve Index.
- **Not done: WebXR.** std_gpu draws with WebGPU on the web, and WebXR
  with WebGPU (XRGPUBinding) is behind a flag in Chrome only; a page that
  works nowhere cannot be tested. xr_open says so on the web, and on macOS
  (no OpenXR runtime; Metal there).

Tests: `test_loopfast` (the same sums with and without the shapes, f32 and
f64, local and global, a failure past an array's end at the same element,
on Windows, Linux, ARM64 and the web); `test_ksl` (+4: halves);
`gpu_train` (+2: halves as 16-bit floats and as words, lavapipe and
WebGPU); `gpu_xr` (60 frames on Monado's simulated headset with its null
compositor: the focused state, both eyes drawn, the eyes a few cm apart, each
projection leaning to its side; skipped where there is no runtime).

## Reads from the card's memory through cached memory (30-11-2026, Gerson)

- gpu_buffer_read of a buffer in the card's memory came back at about 100
  MB/s (40 ms for 4 MB, against 1 ms to write): the staging buffer was
  HOST_VISIBLE | HOST_COHERENT memory without HOST_CACHED, which on
  discrete cards is write-combined -- fast to fill, slow to read.
- Reads now go through a second staging buffer of their own, in
  HOST_VISIBLE | HOST_COHERENT | HOST_CACHED memory; where the card has
  cached memory only without coherence, HOST_VISIBLE | HOST_CACHED, and
  the range is invalidated (vkInvalidateMappedMemoryRanges) before it is
  read. Where it has no cached memory at all, the memory of before. Writes
  keep the write-combined stage, which is what fills fastest.
- vk_alloc_for remembers the flags of the memory it took (vk_got_flags),
  so the stage knows whether it is coherent.

## Offsets in fast loops, KSL functions, windows of buffers (29-11-2026, Gerson)

- **x[base + i].** The loop of pairs takes elements at `i`, `base + i`,
  `i + base` and `i + k` (base an integer variable, local or global, that
  the loop does not assign; k a number 0 or more). Each element with a
  known length is checked before each pair (`base + i + 1` inside, unsigned:
  a negative index leaves the pairs too). With one offset everywhere a pair
  cannot see what one at a time would not; with several, a pair could read
  an element the pair before it wrote (`d[i + 1] = d[i] * 0.5`), so then
  every array written must be a local or a global (a parameter may be
  another array) read only at the offset it is written at, and no
  parameter array may be read: otherwise the loop runs one at a time as
  written. The bounds checks of shape 1 stay for offset indices (the
  offset is not known when compiling).
- **KSL functions.** `fn name(p: T, ...) -> T { ... return e; }` at the top
  of a shader, before the parts. A function sees its parameters (read-only,
  as lets) and its own variables, calls builtins and the functions defined
  before it, and ends with return (returns inside ifs are allowed too). In
  WGSL and MSL it is a function of its own (kf_name_); in SPIR-V an
  OpFunction with OpFunctionParameter values, called with OpFunctionCall,
  one OpTypeFunction a shape. What it may not touch (buffers, uniforms,
  textures, builtins, barrier, discard) keeps it the same in every part
  and every backend: MSL hands resources to the kernel only.
- **while and break.** `while c { }` is a loop on the card (OpLoopMerge,
  the condition in a block of its own); `break` branches to the innermost
  loop's merge, in a while or a loop of bounds known when it runs; the
  repeated `for i in 0..4` has none (it is not a loop on the card).
- **atomic_add of floats.** The buffer becomes uints in every backend and
  its items are read and written through their bits; atomic_add is a loop
  of compare-and-swap (atomicCompareExchangeWeak, atomic_compare_exchange_
  weak_explicit, OpAtomicCompareExchange in a structured loop) and gives the
  old value. No extension (shaderBufferFloat32AtomicAdd is not on every
  card, nor in WebGPU).
- **log, log2, exp2, tanh, tan, atan, ceil**: GLSL.std.450 28, 30, 29, 21,
  15, 18, 9; the same names in WGSL and MSL.
- **Windows of a buffer.** `gpu_set_buffer_range(cs, k, ib, first, n)`
  binds n floats of a buffer from float first (a multiple of 64 floats,
  256 bytes, the largest minStorageBufferOffsetAlignment there is): the
  descriptor's offset and range on Vulkan, the bind group entry's on
  WebGPU, setBuffer's offset on Metal; len<k>_ is the window's items, so
  an index past it is still taken as its last. gpu_buffer goes up to 2^32
  floats (16 GB); a card that cannot allocate as much says so through
  vkAllocateMemory's refusal. The limit a shader sees stays the card's
  maxStorageBufferRange, checked against the window.
- **The slow read, again.** vk_stage_for is the write stage (write-combined
  memory) and stays so; reads go through vk_rstage_for (cached memory)
  since kron_readback.zip.

Tests: `test_loopfast` (+3: offsets, a failure past the end with an offset,
a chain through an array kept one at a time); `test_ksl` (+6: functions,
while and break, the float atomic, what is refused); `gpu_train` (+5: 1000
runs adding 0.5 to one float, functions through a while, log(exp(y)), a
window of a buffer, a window off the alignment refused).

# Arrays as arguments, Unicode names, dropped files, text + i64 (30-11-2026)

- **A global array as an argument** is passed by its address, as a local
  one: `cg_arg_struct_id` answers 3 for it and `cg_e_push_arg` pushes
  `lea rax, [rel __g_name]`. It went through the value path, the first
  element read as the argument, and the callee's indexing crashed.
- **The seventh argument on.** An array or a struct past the sixth is
  pushed as its address (`cg_e_push_addr`: a local's slot, a parameter's
  reference, a global's label, a struct's address); the callee keeps an
  array's address as a reference (`pending_ref`) and copies a struct in
  from it, field by field. Before, both sides took it for a number.
- **UTF-16 for Windows, in Kron.** `hp_to_utf16` and `hp_from_utf16`
  (std_heap) convert, a malformed byte becoming U+FFFD (a name with one is
  still a name); std_file and std_os keep their own buffers (32 800 units
  each, the longest path Windows takes) and call CreateFileW,
  DeleteFileW, MoveFileExW, CreateDirectoryW, RemoveDirectoryW,
  FindFirstFileW/FindNextFileW (WIN32_FIND_DATAW, 592 bytes),
  GetFileAttributesExW, GetEnvironmentVariableW, GetCurrentDirectoryW,
  SetCurrentDirectoryW and CreateProcessW. The runtime reads the command
  line with GetCommandLineW and WideCharToMultiByte(CP_UTF8) before
  splitting it, so `arg_get` is UTF-8. No setting of the system's code
  page (the UTF-8 manifest) is asked of the user.
- **file_modified(path)**: seconds since 1970 UTC, the unit of
  `time_now()`, so `time_now() - file_modified(log)` is an age;
  `file_modified_ms` for changes closer than a second. Linux, ARM64 and
  macOS: `stat` (st_mtime and its nanoseconds at 88 and 96, where every
  Linux and the macOS shim put them); Windows: GetFileAttributesExW's
  ftLastWriteTime.
- **Dropped files.** `window_dropped()` counts the files dropped during
  the last `window_show`, `window_dropped_path(i)` gives each path as the
  address of its UTF-8, valid until the next `window_show` (std_file takes
  an address as a path). Up to 64 files and 64 KB of paths a frame.
  Windows: DragAcceptFiles, WM_DROPFILES read with DragQueryFileW. X11:
  XDND version 5 (XdndAware on the window; XdndPosition answered with
  XdndStatus accepting a copy; at XdndDrop the selection asked as
  text/uri-list; each file:// line kept, its host dropped and %XX
  decoded; XdndFinished). The web gives no paths, so there it stays 0; a
  phone app has no drops.
- **text + i64 is an error.** The integer was joined as its digits without
  a word, and an `i64` that holds a text (an untyped result, a handle kept
  in an integer) joined as its handle: a wrong text and no error. Joining
  an integer is now asked for by name, `text_from_int(n)`; reals still
  join as they are (a real is never a handle). The error points at the
  integer. The new text of a std_text maker (`text_from_int`,
  `text_upper`, ...) on either side of `+` is the joined text itself or
  freed once copied, so `draw("$" + text_from_int(i))` in a loop still
  takes no memory.
- **Columns.** The lexer counted no column for a string literal, the point
  and exponent of a real, a hex number or the second character of an
  operator, so an error after them pointed too far left. They count now
  (a UTF-8 character one column).

Tests: `test_garg` (a global array summed and written by the callee,
arrays and structs as the seventh and eighth arguments, global and local,
a function value); `test_fname` (a folder and a file named in Japanese,
Spanish, Greek and an emoji made, written, read, listed, renamed, entered
and removed; file_modified against time_now). The seven tests that joined
integers use `text_from_int`. Dropped files were tried on Xvfb with a
python-xlib drag source (two files, a %-encoded name, a comment line, a
host) and on Windows (wine) with an HDROP posted to the window.


# Texts freed from any function, the card's memory, whole operands (30-11-2026)

- **New texts from any function.** ld_fresh says which functions give a
  text nobody else holds: 1 std_text's makers (the table, as before), 2
  `file_read_all`, `file_read`, `file_read_line`, `env_get`, `os_cwd`,
  `os_run_output`, `time_text`, `time_date_text` (a table of their own:
  they make the text with std_heap's handles, `text_end(h)`, which the
  walk cannot follow), 3 a function of the program found by the compiler
  (`lf_ensure`). A function declared `-> text`, with one result, starts
  as giving new texts; lo_analyze's walk is run on it with `lf_on`, and
  every return must give one: a join, a call of a function so marked, or
  a text local every write of which is a new text or a `"..."` (copied
  into a text of its own), that the walk saw everywhere and that is never
  kept or given to another name (`lo_wfr`, `ld_keep`). A return of a
  parameter, a global, a list element, a number or a local kept anywhere
  lowers the function, and the passes repeat until none changes (calls
  that go round). What such a call gives is then what std_text's makers
  gave before: an owning local frees it at its next write and at the
  return, a `+` joins it and frees it (on the left it is the joined text
  itself), print frees it, and a call that only reads the parameter it is
  given to frees it when it returns (ld_plan). Before, only std_text's
  makers counted: `var a: text = file_read_all(p)` in a loop leaked every
  round.
- **list_free_texts(l)** (std_text, not std_list: std_list cannot free a
  text) frees each text and the list; a text held twice is freed once,
  the second finding its handle gone, quietly. Returns how many items the
  list had.
- **gpu_memory_bytes(), gpu_memory_total()**: Vulkan's largest
  DEVICE_LOCAL heap; free is VkPhysicalDeviceMemoryBudgetPropertiesEXT's
  heapBudget less heapUsage through vkGetPhysicalDeviceMemoryProperties2
  (the instance is Vulkan 1.1), only when the card lists
  VK_EXT_memory_budget; without it the heap's size, since nothing else
  tells what is in use. Metal: recommendedMaxWorkingSetSize, less
  currentAllocatedSize. WebGPU has no such query: 0. Bytes, not floats.
- **The whole operand under an error.** A type error at an expression is
  shown from its first token (an element's array, a sign) to its last,
  the brackets it opens closed and the ones around it kept: `'words /
  1000'`, `'arr[i % 4]'`, `'(f(1) + 2) * 3'` (cg_err_span, cgk_err_end;
  main_drv shows the bytes between). For `text + i64`, a real where an
  integer goes, and a bit operator on a real.

Tests: `test_textfree` (1500 rounds each of file_read_all into a local, a
local given what functions of the program build, join, choose and give
through recursion, new texts passed to a reader, list_free_texts on
text_split with a text held twice; ob_count shows nothing piled up; and
a global, a list element and a text kept then returned are not freed);
`gpu_train` (+2: the card's memory, a 256 MB buffer leaving no more free).

# The first failure kept, numbers that never fail, presses in a new window (30-11-2026)

- **The first failure is kept.** A thread's failure block (96 bytes: the
  flag, the message, the hint, the trace) grows to 128: [112] counts the
  failures raised while the flag is up and the failure not yet shown,
  [120] keeps the last one's message. `__fail_raise` writes message, hint
  and trace only when the flag is down or the failure was shown;
  otherwise it counts. `print_fail` tells the count and the last message
  after the trace ("and 3 more after it, the last: ...") and marks the
  failure shown ([112] = -1), so a program that prints each failure and
  goes on sees each in turn, as before; `failed()` clears the flag. The
  latest message used to replace the cause: a pool that filled up showed
  as the shape error its caller then raised. Windows: the pool is 256
  blocks of 128 bytes; Linux and the targets made from it: `__fail_main`
  is 128 bytes, and a thread's block already had the room (its stack
  begins far above).
- **text_to_int_or(x, otherwise), text_to_real_or(x, otherwise)**: the
  parse of text_to_int, `otherwise` on any refusal (not a number, not a
  text), the library's error cleared: they never fail. `text_to_int` still
  fails, as asked of it.
- **std_ui and a new window.** std_window counts the windows it opened
  (`win_opened`) and clears the press and release counts at
  `window_open`; std_ui starts afresh on a new window (nothing active,
  nothing pressed) and takes a button already down then as not its own
  until it is let go. A release counts only after a press the UI saw.
  The selection without a click was reported on Windows and could not be
  made to happen here (X11 on Xvfb, a press held before the window and let
  go after it, then a click on a tab: the click alone selects, before and
  after); these rules shut every way a release without its press could
  reach ui_tabs, ui_button and the others.

Tests: `test_failkeep` (two calls failing twice each, shown as the first
with 3 more; shown and failed again; read and failed again; the _or
functions; text_to_int("") still failing).

# Functions with an array parameter (04-12-2026)

- `ld_scan` reads a function from its name to the body's `{` and stops at
  a `;` there, the end of a declaration without a body. An array
  parameter's size has one, `xs: [f64; 8192]`, so every function taking
  an array was refused by the walk: its parameters taken as kept, its
  text locals owning nothing, its result never a new text. Lending,
  owned locals and found results all start from that walk, so all three
  were off for those functions. A `;` inside `[ ]` is now passed over.
  `test_textfree` has a function taking an array that makes a text local
  each call (a global array and a local one passed), one that returns a
  new text, and one that a new text is lent to, 1500 rounds each.

# HTTPS (23-12-2026)

- **The system's TLS, not one of ours.** std_http asks through WinHTTP on
  Windows and libcurl on macOS (`/usr/lib/libcurl.4.dylib`) and Linux
  (`libcurl.so.4`), found with `extern` when first called. A TLS written in
  Kron would need its own list of authorities and its own security fixes;
  the system's is updated with it. Nothing is linked in, and a program that
  does not use std_http does not need them.
- **No switch to accept a bad certificate.** One would end up in programs
  that ship.
- **Redirects are followed in Kron**, the same on both systems: ten at
  most, never from https to http, Authorization and Cookie left behind when
  the host changes, a POST becoming a GET at 301, 302 and 303.
- **404 is an answer.** Only having no answer is a failure.
- **WinHTTP: one session for the program**, never closed, so requests to a
  server share connections. It reports a body cut short as its end, so the
  length announced is compared with what arrived. curl: a handle a request.
- **A client only.** A server goes behind a proxy that does TLS.

Tests: `test_http` (a server in the same program, plain HTTP: the whole of
std_http but the encryption); `tests/net/https_live.kr` by hand, with the
internet. Tried on Linux and Windows (wine) with local TLS servers: a good
certificate, an expired one, one for another name, one self-signed, TLS
1.1, an answer cut short, one too slow, 200 requests from 8 threads.

# A web server, names, texts changed by functions (23-12-2026)

- **std_server has no library.** An `extern` anywhere in a program makes
  its Linux executable a dynamic one, even if never called, so what needs
  one is apart: std_tls (OpenSSL) and std_dns (getaddrinfo). A server
  without them is a single static file. std_tls puts its functions in
  `shared var`s of std_server (open, read, write, close).
- **Threads that wait their turn.** 32 workers; one waits for the next
  connection under lock 18 and answers what it takes, so the others sleep
  on the lock, not on the socket. A worker stays with its connection while
  it is kept, 10 seconds without a byte at most.
- **What is refused**: a request with two lengths (400), a chunked one
  (411), a body or headers past the limit (413, 431), a path with `..`,
  `\`, `:`, `//` or a name that starts with a dot (404), header values with
  line ends (a failure). Nothing about a failure is sent, only 500.
- **https for a server on Linux only.** Windows' Schannel wants the
  certificate in its store and macOS gives no server side to C programs;
  a proxy does it there, and renews certificates too.
- **On the web, std_http is a synchronous XMLHttpRequest**: the program
  runs in a worker, which may wait. Host calls 1240 and 1241. In node, a
  process of its own runs fetch.
- **Texts changed in place.** `ld_mmask`, the parameters a function
  changes and does not keep, was the table of std_text only; a local given
  to `fn row(t: text) { text_add(t, ...); }` was taken as kept and never
  freed. ld_edits finds them for the program's functions: the walk of
  ld_analyze with text_add and the like let through, from every parameter
  not already READ or VIEW, lowered until nothing changes. One that is
  put in a global or a list, or given on to something that keeps it, is
  still kept.

Tests: `test_server` (the server asked by std_http and by hand);
`test_textfree` (+3: changed by functions that call each other, built by
one, changed and kept). By hand: ab (24 at once, 80 000 requests, 1.5 MB
of memory before and after), std_tls with the same requests as plain,
std_http in Chromium with and without CORS.

# WebSockets (23-12-2026)

- **One protocol, four ways to carry it.** std_ws has frames, compression,
  pings and the closing, over a function that reads or writes without
  waiting: a socket, OpenSSL (std_tls), libcurl as a mere TLS connection
  (CONNECT_ONLY) on Linux and macOS, Schannel on Windows. WinHTTP has
  WebSockets, but not compression. std_server_ws still has no `extern`: a
  server is one static file.
- **On Windows the certificate is checked twice.** Schannel does it by
  itself; under wine it does not, and nothing told the difference. So
  sc_trusted asks for the chain and the name before anything is sent.
- **A server's sockets are not its workers'.** A worker hands the
  connection over and goes on; 4 threads wait on all of them with poll. What
  is sent goes at once if the network takes it, else it waits in the
  socket's queue, 16 MB at most, then the socket is let go: one that does
  not read cannot stop a room.
- **Each message is compressed by itself** (no context takeover on what we
  send). A little larger, but no 32 KB window for each socket, and one
  compressed message serves a whole room. As a client we keep the server's
  window when it wants it.
- **Pages of other addresses are refused** unless allowed: a browser sends a
  visitor's cookies with a WebSocket whatever page opens it.
- **On the web** the WebSocket is the page's: the program's thread sleeps and
  would never get its events. The page writes into a ring in the program's
  memory; calls 1250 to 1252. On node a thread of its own holds it.
- **A ws_send copies its text**: reading it by address hides from the
  compiler that it is only read, and the caller's would never be freed.
- **A datagram wakes the threads.** Its mark is cleared after it is read,
  not before; the other way round a wake could be lost, and was.
- **poll on Linux ARM64** is ppoll; the table had no entry for it.
- Not here: WebSockets over HTTP/2 and HTTP/3 (RFC 8441, 9220).

Tests: `test_websocket` (both sides, all of the above that fits). By hand:
the Python `websockets` and node `ws` libraries on the other side; 78 frames
and handshakes, wrong ones most of them (also ARM64 under qemu and Windows
under wine); 3000 sockets in a room, 20 messages to all in 0.35 s; memory the
same after 6000 connections; bad certificates refused on both systems;
Chromium; inflate against zlib on 600 inputs, half of them damaged.

# TLS on every system, HTTP/2, the network on phones (23-12-2026)

- **No cryptography of ours.** TLS is always the system's: OpenSSL,
  LibreSSL, Schannel, Java's, Apple's. What Kron writes is what goes over it.
- **A server on Windows** (std_tls_win): Schannel takes a key only from a key
  store, so the PEM one is put in the user's, by CNG (RSA and elliptic) or
  else by the older CryptoAPI (RSA), under a name made from the key: the same
  key does not pile up. The certificates that sign it go to the user's
  intermediate ones, or Schannel would not send them.
- **HTTP/2 is one worker's per connection**: it reads, calls the app for one
  request after another and sends the answers in turns, 16 KB of each, as the
  windows allow. An answer is HTTP/1.1's head turned into HPACK, so app,
  std_server and server_file did not change. Bodies and headers have limits,
  and so do requests taken back (a known attack) and blocks of headers that
  never end.
- **HPACK written plainly**: the fixed table for the status, no Huffman and
  nothing remembered. Read, all of it is understood.
- **WebSockets stay on HTTP/1.1**: a browser opens its own connection for
  them when the server does not offer them in HTTP/2, and they are looked
  after by std_server_ws's threads instead of holding a worker.
- **Phones: a thread between.** Neither Java's nor Apple's TLS gives a socket
  to wait on. A thread holds the connection and copies to and from a pair of
  sockets; std_websocket's and std_http_own's end is a socket like any other.
- **Java looks at stacks.** A thread whose stack pointer is outside the stack
  the system knows gets a StackOverflowError at once. Kron code called by C
  moves to a stack of its own, so pn_thread makes threads whose stack, as the
  system sees it, is already laid out as Kron's, with a mark; __lib_stack
  sees the mark and stays.
- **HTTP/3 was not here** yet: QUIC needs its own transport and TLS's insides,
  which the systems' libraries do not give in one way (see its section, below).

Tests: `test_http2` (RFC 7541's examples; a server spoken to by hand),
`test_tls` (RSA and elliptic; under wine the elliptic key is refused, since
wine's CNG has no PKCS#8). By hand: h2spec (generic, HTTP/2 and HPACK, with
--strict) on Linux and Windows; h2load; Chromium over HTTP/2 with a WebSocket
beside it; std_http and std_websocket inside a desktop Java
(tests/net/java), 700 connections, -Xcheck:jni. CFStream (iOS) and macOS's
OpenSSL are only compiled: there is no Mac here.

# IPv6 (23-12-2026)

- **One listening socket for both**: an IPv6 one with IPV6_V6ONLY off, which
  sees IPv4 as ::ffff:a.b.c.d; these are always shown as a.b.c.d. A system
  without IPv6 gets the IPv4 socket as before. A port that is taken is a
  failure, not a reason to try the other.
- **server_run_local has two**, 127.0.0.1 and ::1: no one address is "this
  computer" in both, and browsers try ::1 first for localhost.
- **Addresses are raced** (dns_race, RFC 8305): one kind and then the other,
  250 ms apart, none dropped until one answers. Connected means that
  getpeername answers, which is the same everywhere; on Windows select waits
  for them, since WSAPoll did not tell of failed ones before Windows 10 2004.
- **net_lookup still prefers IPv4**: programs pass it to functions of four
  numbers. net_lookup_all has everything.
- **std_ip has no `extern`**, so a static server can use it. An interface is
  given by number (fe80::1%2), not by name.
- **[ ] on what is not an array is an error** (semantic kind 12). `p[0] = 7`
  with p a ptr<T> or an i64 took the variable's own place for an array and
  wrote over its neighbours, without a word. Found writing std_ip; no program
  of the repository did it.

Tests: `test_ip` (without IPv6 it prints what it would have), `test_ptrindex_bad`.
Claude's machine has no IPv6, so by hand in a virtual one that has: servers
and clients of http, https, ws and wss over ::1 and another address, a name
whose IPv6 goes nowhere, the same under wine, std_http without libcurl, ARM64.
3034 addresses read and written as Python's ipaddress does.

# Files from forms; texts that stayed behind (23-12-2026)

- **One reader, fed as bytes come** (std_multipart, up_feed), for a form in
  memory, HTTP/1.1 and HTTP/2. The end of a part is searched for with
  Horspool's skips; what may be the start of a mark waits for more.
- **Two limits.** server_max_body is for memory, server_max_upload for what
  goes by the disk, off until asked for: a server that expects no files must
  not have its disk filled. A file goes to disk past 1 MB, or when the form's
  files fill half of the memory allowed; the other half is for text fields.
- **Names are made safe always**, for every system and not only the one it
  runs on: folders are moved between them. The name as it was sent is not
  offered. Browsers' %22, %0D and %0A are read back, no other %XX.
- **A field with no file chosen** comes with an empty name: server_upload
  gives 0 for it.
- **A malformed long form is a 400; a short one just has no fields**: it is
  read only when the program asks for a field, and server_body still has it.
- **After a 413 the rest is read for 3 seconds at most** and thrown away:
  closing at once made clients see a broken connection, not the answer.
- **`return "";` beside `return made;`** kept the function from counting as
  one that gives new texts, and its callers from freeing any. The "..." is
  now copied there (cg_e_return); a function with only "..."s makes none.
- **`return t;` hands t's text over**: its slot is set to 0 before the
  return label frees the rest (lo_handed). Before, a local that was returned
  owned nothing, and `t = t + x` in a loop left every text but the last.
  Returned any other way (`return f(t);`, `return a, t;`, by another name)
  it still owns nothing.
- **ld_file_mask, ld_http_mask**: the walk sees a path given by address to
  the system and calls it kept; these are known to be only read.

Tests: `test_upload`, `test_textfree` (+3). By hand: curl and Chromium with
files of 600 MB on Linux and wine, contents made of almost-marks cut at every
length, clients that leave in the middle; nothing left on disk or in memory.

# Answers in parts, and events (23-12-2026)

- **An open answer keeps no worker.** One thread, the parking, polls all the
  connections with nothing to do and gives one back to the workers when its
  peer says something, takes bytes again, or a feed of its got some. A browser
  asks for everything over one HTTP/2 connection: one open EventSource would
  have kept a worker for as long as the page, and 32 pages the whole server.
- **A feed** is what waits to be sent to one reader, with a number; any thread
  adds to it, the worker that has the connection sends. Numbers have a
  generation: one of a page that left finds nothing.
- **server_begin over HTTP/2 hands the connection to another worker** at once,
  and the one that runs app only fills the feed: the page's other requests go
  on meanwhile. The state of a connection is therefore a block (sv_serve's
  numbers, h2_serve can go on where it was), and app's request no longer knows
  its connection (its address is kept as a text).
- **As many workers as the server was given are always free**: one that goes
  into a long answer starts another. They stay, up to the most there were at
  once; threads that end would have to be waited for.
- **A slow reader** of server_write makes app wait (512 KB may wait); nothing
  taken for 10 seconds and it is let go. One of events is let go at 1 MB: app
  must not wait there, it is telling many. News for a reader that is full do
  not wake anybody.
- **Events end when the server stops, answers in parts have 5 seconds.**
- **What is cut is seen as cut**: no last chunk in HTTP/1.1, RST_STREAM in
  HTTP/2. wine's WinHTTP takes it for the end; real Windows is to be tried.
- **The client calls a function with each piece**, on the thread that asked: a
  callback of libcurl, WinHttpQueryDataAvailable, our own HTTP/1.1. A page's
  synchronous request cannot give parts, so there the page asks with fetch and
  writes into the same kind of ring as for WebSockets (call 1242).
- **http_events_follow doubles its wait** only while nothing at all comes, a
  minute at most.
- **listen asks for a queue of 4096** (it was 128): a burst of new
  connections waited a second each for the system's second try.
- HTTP/2's fixed table of headers is one for all connections.

Tests: `test_events`. By hand: twelve EventSources on one connection of
Chromium, the server stopped and started, 9000 readers, readers that do not
read, h2spec again (147 of 147 over TLS), std_http on node and in Chromium.

# Compressed answers (23-12-2026)

- **gzip only**, which everybody takes; brotli needs a 120 KB dictionary.
- **On from the start, from 1 KB**, for kinds that get shorter. server_plain is
  for pages where a secret and a visitor's words are compressed together
  (BREACH); the manual says so.
- **Files are kept compressed**, 64 MB of them at most, the ones not used go
  first; by path, length and date. The compressed one has an ETag of its own.
  A request for a part of a file gets the file as it is. Over 32 MB: as it is.
- **An answer in parts is one gzip stream**: each part ends on a byte (an empty
  block), so the browser shows it at once. It costs some 10 bytes a part.
- **The client undoes it itself on Windows and phones.** WinHTTP has an option
  for it, but whether it changes Content-Length, by which we know that a body
  is whole, is not written down, and wine has it only as an empty function. libcurl
  does it on Linux and macOS, the browser on the web. http_stream and
  http_download on Windows and phones ask for it as it is.

Tests: `test_gzip`. By hand: files both ways with the system's gzip, 400 broken
ones, curl over HTTP/1.1 and HTTP/2, Chromium, std_http on wine, node and
without libcurl.

# TLS for any protocol (23-12-2026)

- **A module of its own, std_secure**, not std_net: std_net needs no library
  and stays so. OpenSSL's functions are in std_openssl now, for std_tls too.
- **The certificate is always checked, with no way around.** What people want
  the switch for is a server of their own, and secure_trust is for that: one
  certificate more, for std_secure alone, the dates and the name still looked
  at. A single certificate is enough, not only an authority's.
- **On Windows with secure_trust Schannel does not decide** (manual
  validation): sc_trusted does, first with the system's list, then with a
  chain that has one of the program's certificates byte by byte and no other
  fault than its root. It now reads the chain's own faults as well: wine's
  policy let a chain without a root by. The version agreed on is looked at
  too: wine took TLS 1.1.
- **The socket never waits; we do**, outside the library: so one thread may
  read while another writes, though OpenSSL allows one at a time.
- **An end that was not said** is not a failure, since many servers never say
  it, but secure_whole tells.
- **secure_accept waits 10 seconds at most**, in the client's thread.
- Not here: certificates of clients, and choosing a protocol (ALPN).
- **thread_start made the compiler give up** on freeing the texts of the
  function that calls it. What it is given counts as kept, the rest as ever.
  deflate, inflate, gzip and gunzip are known to give new texts.

Tests: `test_secure`. By hand: certificates that are expired, of another name,
signed by nobody, and TLS 1.1, on Linux and wine with the same answers; a
server on one and a client on the other. macOS is only compiled.

# Web pages of glass (23-12-2026)

- **std_web writes HTML, it does not draw.** std_ui draws every pixel, also on
  the web target; a site wants text that is searched, copied, read aloud and
  filled in by the browser. So the page is HTML and the browser does the glass
  (backdrop-filter).
- **Glass needs something behind it.** The usual soft gradient leaves nothing to
  see through it; the scenes are large flat shapes with hard edges, so that the
  blur is seen where an edge goes under a panel. They are drawn in the page
  itself (SVG, 1 KB), in colors of their own for light and dark.
- **One page is one text**: no fonts, scripts or styles from elsewhere. 17 KB, 6
  compressed.
- **Escaped unless its name says otherwise.** An address with a scheme other
  than http, https, mailto and tel goes to "#", also with blanks before it.
- **Only panels blur.** What is inside one (fields, tabs, tags) is a tint: a
  blur inside a blur sees nothing and costs a layer each.
- **Contrast is measured, not guessed**: every text of the example against the
  pixels behind it, five scenes, both tones, two widths, while scrolling: 4.5 at
  the least. Changing a scene or a tint wants it measured again.
- **It gives way**: solid for prefers-reduced-transparency, prefers-contrast and
  browsers without backdrop-filter. Hammered glass (an SVG filter behind the
  panel) is Chromium's alone; the page's script takes it off elsewhere.
- Seen in Chromium only: Safari and Firefox are to be tried.

Tests: `test_web`. By hand: tabs, dialog, slider, form and live texts of
web_harbor.kr in Chromium; 1800 pages a second, memory flat.

# Web pages in many styles (23-12-2026)

- **A style is a table of colors and a few rules, never another set of calls.**
  The blocks have one HTML; what each style adds is 1 to 9 KB of CSS, and only
  the chosen one goes in the page (19 to 27 KB, 9 compressed).
- **Thirteen that are far apart** instead of many that differ in their colors:
  for that there are web_colors, web_accent, web_corners and web_font over any.
- **web_colors refuses what is not read** (less than 4.5 to 1), and an ink that
  is only just read (less than 7) is not thinned for the secondary texts.
  Letters on the accent are white where white has 4.5, else black.
- **Paper and Swiss have no boxes**, so their words touch the edge of the sheet;
  with a scene, a photo or colors of one's own the sheet is seen, and they get
  air inside.
- **Charts are of one series**, in the accent color, with the value of a point
  when it is pointed at or focused; bars say theirs always. The curve starts at
  zero or below.
- No fonts are sent: each style names those the systems have, so its letters
  are not the same everywhere (Sketch wants a hand-written one; Windows and
  macOS have it, this Linux did not).
- Measured in Chromium: every style in both tones, at 1280 and 390 pixels, also
  with colors of one's own and over the scenes: no text under 4.5, nothing
  wider than the screen. Safari and Firefox are to be tried.

Tests: `test_web` (every block with hostile texts in the 13 styles; colors;
charts; memory).

# The thirteen looks, drawn by Kron (23-12-2026, Gerson: without CSS)

- **A module of its own.** The compiler keeps every function of the modules a
  program acquires, so with the styles inside std_ui each program would have
  grown by half a megabyte. std_ui only asks, through one function value
  (`ui_look`), how a thing is drawn; std_ui_styles answers. A program of std_ui
  alone grew by 2 KB, and its pictures are the same to the pixel.
- **One painter.** A shape is a rounded rectangle seen from its edge: the
  distance to it, through a table, gives the alpha. Fills, lines, shadows,
  glows and dents are other tables. Only integers, but for the ring and the
  circles of the scenes, so the picture is the same on every system.
- **The background is drawn once** and copied each frame; the glass takes its
  color from a second copy out of focus (three means of eleven at a quarter of
  the size). So what is blurred is the scene, not the controls under a menu.
- **Letters are pictures**, made here from free fonts, 191 a face, at two sizes:
  they do not grow with the window.
- **Every control stays where it was**, title included, so a layout fits all.
- A frame of ui_styles.kr (1160 x 612) takes 4 to 17 ms on one core.

Tests: `test_ui`, with no window: every style against the others and itself,
its contrast, its controls clicked, the plain look before and after.

# A certificate and a key that are no pair, on Windows (24-12-2026)

Gerson's Windows PC took them where wine refuses: Schannel only hands out
the credentials, and each visitor's handshake would fail. std_tls_win compares
them itself now (`tw_pair`: the modulus, or the elliptic public half) before
the key goes into the system's store. A key without its public half, or of
another kind (Ed25519), is taken at its word. Everything else of the suite
passed there, the elliptic key and the 3 MB each way included.

Tests: `test_tlspair` (on every system, it only reads the files), `test_tls`,
`test_secure`.

# HTTP/3 (24-12-2026)

- **QUIC is Kron's own** (std_quic), one source for every system: msquic and
  OpenSSL's QUIC are not on every computer, nor alike. Only the cryptography
  is the system's, behind std_cipher: SHA-256, AES-GCM, the exchange of keys,
  signatures and certificates, by libcrypto or by CNG.
- **One suite**, AES-128-GCM with SHA-256, which every QUIC has to speak;
  X25519, or P-256 where the system has no X25519 (then a client that did not
  send that half is asked again, which costs a round trip).
- **One thread has all the connections of a server**, so nothing in std_quic
  is locked. What app answers goes to it through a box; a datagram wakes it,
  as with the parking. app runs in std_server's workers, eight at a time for
  a visitor, so one of them does not take all.
- **Each request is a connection of std_server** (SC_H3): app, forms, answers
  in parts and events are the ones there were; std_http2 reads the headers.
- **Two sockets**, IPv4 and IPv6, instead of one for both: an answer leaves
  with the address the system chooses, so on a computer with several
  addresses of one kind the question may have come to another; browsers then
  stay with HTTP/2.
- **No table of headers** (QPACK's capacity 0), no 0-RTT, no Retry of our own,
  no server push, no priorities: streams send in turns.
- **CUBIC, spread over the round trip**, 1200 bytes a packet and 1452 when a
  try arrives. When it starts and the round trips grow, it goes slower instead
  of stopping there: a computer that is busy for a moment looks the same.
- **Chrome takes HTTP/3 only from an authority everybody knows**; its log says
  QUIC_CERT_ROOT_NOT_KNOWN. No setting of the server changes that.
- **Imports nest 16 levels** (they did 8): std_http3's go to 11.

Tests: `test_http3` (RFC 9204's and 9001's examples; a server and a client,
twenty at once, and over a wire that loses one packet of 13), the same output
on Linux, ARM64 (qemu) and Windows (wine). By hand: aioquic as client and as
server, with Retry; what no client should send (28 cases, each its error);
13,000 packets of noise and broken hellos; Chromium, `https_check h3` 9 of 9;
90,000 requests with no memory left behind. Real Windows and macOS are to be
tried.

# Any name for a function (24-12-2026)

- A function's label is its name, and three kinds of names meant something
  else: a register (`r8`, `bl`, `RAX`; an error since 18-10-2026), a word of
  karm's (`times`, `db`, `equ`, `resq`, which did not link for ARM64), and a
  function of Windows (`ExitProcess`, `WriteFile`: it linked, and the runtime
  called the program's instead of the system's, so it ended without a word).
- **Those get `__f_` before their label** (`cg_is_asmword`, `emit_fn`); all the
  others are as they were, so the assembly reads the same. With a capital at
  the start all of them do: no list of Windows' functions to keep.
- An exported one keeps its name, others call it by that; so a register is
  still an error there. Traces and the debugger show the name as written.

Tests: `test_regname`, `test_regname_bad`.

# What a kernel needs (24-12-2026)

- **The instructions are calls of the preamble**, `__cpu_...`, not text in the
  middle of a function: the register allocator sees a call like any other. The
  names are not reserved; the program's own come first.
- **An isr is two pieces**: its body, compiled as a function with the
  allocator, and an entry that keeps the registers. `fxsave` only when the word
  xmm is anywhere in the program: a kernel of whole numbers does not pay for
  it, nor needs SSE turned on. An error code or a 0 in its place makes the
  frame the same for every vector.
- The number after `ring` was taken for the vector: `vector 13 ring 3` said 3.
- **An isr has a failure of its own**: the interrupted program's waits outside,
  so a tick between a call and its `if failed()` changes nothing.
- **No address in the data**: `__fnrec_*` start at 0 and `main` fills them, and
  the place of a failure is a text, not a table to walk. So a `--bare` program
  has no list of addresses to correct, but for the tables of `isa` and of the
  declarative modules. A `.efi` has relocations for those.
- **bare_print** and not a driver for the serial port: only the kernel knows
  where its words go.
- `--target=uefi` is the `--bare` program in a PE of the firmware's kind.
- **main turns the reals on** (CR4, CR0) in a `--bare` program that has any:
  after mbr.asm or boot.asm they were off and the first one was an invalid
  instruction. Other processors than the first have to do it themselves.

Tests: `test_bare` (RUNTESTS builds it; run in qemu it gives
tests/bare/test_bare.txt as a `.efi`, after mbr.asm and after boot.asm), `test_cpu_bad`, `test_isrframe_bad`. Not tried on a real PC.

# Limits for a large program, and calls that cost less (24-12-2026)

The game engine reached them: 17 MB of ARM64 assembly, 78,557 labels.

- **A table that is full is an error that names it.** Several stayed silent and
  the program came out wrong: structs, enums, fields, enum members, globals,
  functions kept as values, lists. `cg_table_full` says it, once. kasm called
  a full label table "a label defined nowhere", and karm wrote its code past
  the end of its buffer; both name the limit now.
- **A name declared twice in a function with structs of two sizes** kept the
  first one's slots, and the second wrote over other locals. `var_room` holds
  how many slots a name has: a bigger one gets its own.
- **Tables by function go with CG_MAX_FUNCS**, also those that hold several
  entries for each: `pe_esc` (8), `sl_popen` (64).
- The compiler reserves 1.35 GB of address space (0.87 before); it touches
  what the program needs.
- **The heap's lock is taken once there are threads.** `__kron_mt` is 0 until
  the first `thread_start`, which sets it for good before the thread exists;
  a library, or a program with functions C calls, starts at 1. The library
  starts no thread with that lock held, so nothing is given that was not
  taken. Only `HP_LOCK`: a program's own locks are always taken.
- **list_get and list_set look at the list themselves** and call the long way
  only for what is wrong. With the lock, reading an element takes about a
  third of the time it did.
- **A function of one line is computed where it is called** (cg_inline.kr), if
  nothing in it can fail, call or branch: so no failure loses its place, and
  the order of what happens is the same. Its arguments go to slots of the
  caller's frame, integers and reals apart. No division of integers.

Tests: `test_inline`, `test_enums_many_bad`, `test_globals_many_bad`.

# Fields and members that do not exist (25-12-2026)

- `a.gone = 7` compiled, and **wrote over the first field** of `a`: a chain
  that found no field was left at offset 0. The same happened with a field of a
  number (`n.x = 3` changed `n`), a name never declared, `mk().x`, `l[0].x` and
  `var a = mk(); a.x` (`a` has no struct when it is not declared with one).
  `Enum.NOPE` was 0. `S { 1, 2, 3 }` with two fields wrote past the struct.
- **The semantic pass says it** (kinds 13 to 15) with the struct and its
  fields. It finds the variable the way codegen does: the last one of that
  name in the function, else the global; a function value's names end with it.
- **Codegen says what is left** (`cg_member_check`): a field of what is no
  struct. A call's result and an element of a list are refused, not computed.
- The compiler had the mistake itself, twice: `d.left.kind` in cg_expr.kr, an
  i64 read as a token.

Tests: `test_fieldname`, `test_field_bad`, `test_fieldread_bad`,
`test_fieldbase_bad`, `test_member_bad`.

# Whole arrays, and calling what is no function (25-12-2026)

- `a = [1.0, 2.0, 3.0]` made a list and put its handle in the first element;
  `b = c` copied the first element; `b = 5` wrote it. In a declaration, rows
  and structs stored garbage and a value too many was dropped. All of it goes
  through one place now, `cg_arr_store` (codegen/cg_array.kr): copied whole,
  or an error.
- **The values are computed before the array is written** (in slots of the
  frame) unless they are numbers written out: `v = [v[1], v[0]]` swaps.
- **The elements not given are 0**, in an assignment too and each time a
  declaration in a loop runs: `[1]` is a whole value, not a part of one.
- `sum([1, 2])` with an array parameter is an error: it passed a list's handle
  as an address.
- **`room(5)` with an array, a struct, a real, a text, a list or a map is an
  error** (`cg_callable`). A plain `i64` is still called: it may hold a
  function, and its type does not say.
- `t[1](4)` lost the index and called `t[0]`: refused, like `s.field(4)`. The
  function goes to a variable first.
- A struct given a number (`rec = 5`) took it in its first field: an error.

Tests: `test_arraylit`, `test_callarray_bad`, `test_calltable_bad`,
`test_arraymany_bad`, `test_arraysingle_bad`, `test_arrayarg_bad`.

# What KronOS asked for next (26-12-2026)

- **The data of a bare program begin on a page.** The preamble says
  `section .data align=4096`, which kasm now reads: up to 4 KB more, for a code
  that nobody can write. The multiple is of the address, org and all. kasm
  defines `__code_start`, `__data_start`, `__bss_start` and `__image_end`
  after pass one, when the sizes are known; `image_code()` and the rest read
  them.
- **`--bare=user`** ends in the program's `bare_exit(code)`, and it is an error
  not to have one: there is no other end that every system would understand.
  What needs privileges is an error too, instead of a fault when it runs.
- **`isr_reals()` makes every isr keep the xmm**: a system that has no reals of
  its own still has to keep those of the programs it interrupts.
- **`cpu_start_code` writes the code and does not start the processor**: the
  APIC is the system's. The new processor takes CR4, EFER and CR0 from the one
  that calls, without what 16 bits do not admit (PCIDE, CET, VMXE), and enters
  64 bits with one write to CR0.
- **os_run gives the lock back while it waits**, os_run_output too, reading
  included. What was in common variables is kept apart before. `os_start` on
  Linux is a child of a child that has ended, so no zombie is left.
- **`--krn` and `--target=krn` make a .krn**; `--jpx`, the old name, stays. The
  file has its code and data on pages, `image_size`, a name and the
  capabilities; it was limited to 2 MB, unchecked, and is written now in the
  64 MB buffer the others use.

Tests: `test_cpus` (qemu, two processors), `test_osthread`.

# Streams, global structs and empty function values (26-12-2026)

- **A `"..."` is a stream where one is expected** (`cg_mark_stream`). Only the
  declaration knew the length: `s = "abc"`, `var t: stream = s`, `return "abc"`
  and a global left it at 0, and `f("abc")` read the letters as the pair. The
  mark goes on the literal's node, so every path that takes a struct takes it;
  anywhere else it is still an address.
- **A global struct's first value was ignored**: `var g: P = P { x: 4 }` began
  at zero, and `var b: [i64; 3] = a` too. `cg_global_init_one` stores them when
  main begins.
- **A struct parameter takes that struct** (`cg_check_struct_args`): a number
  was read as an address.
- **A call through a value under 64 KB fails** instead of ending the program
  (`cg_emit_fnval_check`; 4096 without a system, where a kernel may live low).
  An `i64` may still hold a function: refusing it would break programs that
  keep them in arrays. A large number that is no function is not caught.

Tests: `test_streamval`, `test_fnempty`, `test_structarg_bad`.

# Lists in fields, lines past 65535, system calls in threads (26-12-2026)

- **A field that is a `list<S>` is a list of a struct** (`cg_list_struct`).
  Only variables were recorded, so `list_len(k.items)` counted words and
  `return k.items[t]` was no struct. The parser records the field's token too.
- **`s.items[i]` goes by the struct, not by the field's name**
  (`sem_field_coll`). The parser picks the call by name alone; with `items` a
  list of reals in one struct and of a struct in another, one of them took the
  other's call. The semantic pass knows the struct and puts the right one. A
  field that is no collection is an error there.
- **Lines take 32 bits in tokens and nodes.** They took 16, and a program that
  passed 65535 lines with its modules named another file in every message and
  trace. The size of both records is the same: the column moved.
- **An error of the code generator always has a line**: its token's, one of the
  expression's, or the statement's (`cg_expr_tok`, `cgk_err_tok`). The first
  error is the one told.
- **What `dll_proc` gives is no function of the program** (`cg_is_foreign`).
  The thread check took `call p(args)` for any function whose address is taken
  with as many arguments, so `file_close` in a thread reached the program's
  callbacks. A global or a local that only takes `dll_proc(...)` or numbers
  written out reaches none; one that takes anything else is as before.

Tests: `test_fieldlist`, `test_threadfile`, `test_longlines`,
`test_retstruct_bad`, `test_fieldkind_bad`, `test_threadptr_bad`.

# Lines inside a text, 16384 globals (26-12-2026)

- **The line ends inside a `"..."` count.** The lexer went over them without
  adding to the line, so every message and trace below a text of several lines
  named an earlier line, and with many modules another file. A `\` before the
  end of the line counts too; a CR takes no column. The token keeps the line it
  begins on.
- **16384 globals and constants** (`CG_MAX_GLOBALS`), 4096 before. Its twelve
  tables grew with it, and so did the parser's list of declarations
  (`NG_MAXDECL`, 32768): functions, globals, structs and enums share it, and
  past its end a name declared twice went unseen.
- **Globals and functions are found by a hash of the name** (`cg_find_name`,
  and `ng_d_next` for the names declared twice). The first of a name is still
  the one found.

Tests: `test_textlines`, `test_manyglobals`, `test_globals_many_bad`.

# Real numbers, *p, setcc (26-12-2026)

- **A NaN compares false in everything but `!=`** (`cg_e_fcompare`). After
  `ucomisd` a NaN sets below and equal, so the tests are made of above and
  above-or-equal alone, with the operands turned for `<` and `<=`; `==` is both
  sides above-or-equal.
- **`-x` turns the sign.** It was `0 - x`, which gives 0.0 for 0.0. `print` and
  `text_from_real` still show -0.0 with no sign.
- **A real written out is the double nearest to it** (`ks_dec`), a tie the even
  one: whole numbers of up to 800 digits, divided bit by bit; up to 15 digits
  and a power of ten to 22 go the short way, exact in doubles. `text_to_real`
  has the same (`tx_dec`), so what a program reads and what it has written
  agree. The code is there twice: a program needs no new module for it.
- **`*p` has the type of `p`** (`cg_ptr_elem`): `ptr<f64>`, `ptr<f32>` and the
  integers of 1, 2 and 4 bytes, for a variable, a field, a cast and `p + n`. It
  took eight bytes as an integer always. `*p = v` was refused.
- **`setcc` writes the register it names.** kasm wrote `al` whatever was
  asked, with no error, and `movzx r64, r16` took a byte.
- What a text of several lines holds at each end of line is what the file has:
  CR LF in a file saved so.

Tests: `test_nan`, `test_realbits`, `test_deref`, `kasmset`.

# Eleven registers, sixteen bytes at a time, the .exe (27-12-2026)

- **rsi, rdi and r8-r11 take locals too** (`cg_ir.kr`). Only the ones no call
  finds alive, and where the function's own text is not using the register:
  `ra_events` reads the text line by line and two livenesses follow (by name,
  and what a call may take). A call loses all six. rsi and rdi are put back at
  the end, as Windows asks; r8-r11 are not: assembly that calls a Kron function
  cannot count on them, as with any function.
- **A local weighs by where it is used**: eight times more for each loop
  around. The 64 heaviest of the function are the candidates; they were the
  first 64.
- **What waits while an operand or an argument is worked out is a temporary**
  (`ir_keep`), in a register when there is one and on the stack if not.
- **Fewer moves**: `ra_peep_mov` drops what goes through rax and is not read
  after. `&&` and `||` in a condition jump from each side. A loop's test is
  repeated at its end. What a bounds check does when it fails goes after the
  function (`kt_cold`), its line in the trace's record with the others.
- **No bounds check where the index cannot pass**: `x & 255`, an element of a
  `u8` or `u16` array, `peek8` (`lp_below`).
- **`bytes16_` and `words8_`** (`cg_vec.kr`): SSE2, NEON, wasm SIMD.
- **A function that fails gives 0 in every result.** From the second on they
  held whatever was in the registers.
- **A local of an earlier function is not a name of this one** (`sem_lookup`).
  It passed, and only the assembler complained.
- **A Windows program is relocatable**, with ASLR and DEP, a checksum, and its
  name and version (`pw_resources`). The name is the source file's, so that a
  compiler is the same bytes whatever it is called. Tried on images moved to
  an address nobody can have, the compiler among them.

Checked with programs made at random (over 800), the same with the allocator
on and off, on ARM64 and on the web; the instructions against NASM.

Tests: `test_registers`, `test_bytes16`, `test_localname_bad`, `test_vec_bad`.

---

## The runtime calls Windows with an aligned stack (28-12-2026)

A text made inside an expression keeps an 8 byte slot on the stack, so a
function called in there starts off a multiple of 16. The routines of the
runtime passed that stack on, and Windows may stop the program with
0xC0000005: `say(text_from_int(put(s)))`, with `savefile` inside `put`, did.

- **Every routine that calls Windows aligns the stack itself**
  (`and rsp, -16`) and finds its saved registers from rbp: files, printing,
  keys and mouse, threads, locks, clocks, the processor count. Some already
  did; fifteen did not. The slot stays at 8 bytes: aligning where it matters
  also covers a function called with other temporaries on the stack.
- **Checked call by call.** Wine forgives a misaligned stack, so a passing
  test proves nothing there. Each import of a program was sent through a
  check that stops it when the stack is off: the suite and the compiler
  building itself pass, and the example above stops with the old compiler.

Test: `test_stackalign`.

---

## Division by a known number, and leaving before the frame (29-12-2026)

Six small programs were timed against the same ones in Rust (-O3). Kron took
5.7 times as long where the time goes in / and %, and 2.5 in recursive calls.

- **No idiv by a constant** (`cg_quick.kr`): a power of two is a shift, any
  other number up to 2^31 - 1 a multiplication by its inverse (Granlund and
  Montgomery). `x % 8 == 0` only looks at the low bits. A `const` counts as
  its number. Unsigned by a number that is not a power of two still divides.
  ARM64 and the web take the powers of two alone: they divide well.
- **`if n < 2 { return n; }` at the start is answered from the registers**,
  before the frame, and left out of the body. Whole-number parameters, the
  first five, compared with each other or with numbers; not with --debug.
  Dropping the shadow space of a call, or keeping temporaries in registers
  and not pushed, was timed too and gained nothing: not done.
- **A u64 parameter is unsigned.** Its flag was lost on the way in, so it was
  compared, divided and shifted as signed; a local was right.
- kasm: `imul reg`, the 128-bit product.

Same machine, best of three: 3n+1 854 to 272 ms, fib(40) 587 to 427 ms.

Checked with 315,576 divisions against idiv, and over 200 programs made at
random against the compiler before, 31 of them on ARM64 and the web.

Tests: `test_divconst`, `test_uparam`.

---

## Shorter code, functions on 16, products kept over a loop (29-12-2026)

The plan was to remove the moves between registers. Done by hand on the
assembly of six programs it gained nothing on whole numbers and 3 to 8% on
reals: a processor renames them away. What did matter was elsewhere.

- **kasm writes jumps of two bytes** (`ks_jump`). Every one took five or six,
  near or not. No pass more: in pass two a label behind is known, and one
  ahead can only have come nearer than pass one saw it. An `align` in between
  can push it away again: found at the end, and then all is done again with
  long jumps. Flat binaries with `org` keep them long.
- Shorter forms of rax with a number, of [base+N] with a small N, and of a
  number of 32 bits. The compiler's own assembly, 180,549 instructions, comes
  out as NASM makes it: the same instructions, the same targets.
- **A function begins on a multiple of 16.** fib(40) took from 377 to 498 ms
  depending on where it fell. Aligning loops gained nothing: not done.
- **`y * W` in the loop over x is made once** (`qk_hoist`): a local that
  neither the loop nor a pointer can change, by a number or another such local.
- **Reals**: the right side goes to xmm1 without the left one going through
  the stack, when it is a number, a global or an element; an operand in a
  register is used where it is.

Same machine, against yesterday's: 3n+1 270 to 235 ms, matrices 31 to 22,
fib 418 to 393; programs 3 to 6% smaller.

Tests: `test_hoist`, `test_nearjump`, `test_farjump`.
