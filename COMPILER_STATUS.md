# KRON COMPILER — STATUS

Kron is a systems language for programs that must not crash on bad memory or
race between threads, and must run without a runtime underneath: native
code for Windows, Linux (x86-64 and ARM64) and macOS on Apple silicon, and
WebAssembly for the web, from one source.

The compiler is written in x86-64 assembly and, part by part, in Kron:
since 19-10-2026 the lexer, the parser, the semantic pass, the code
generator and the assembler are Kron (`lexer/lexer.kr`, `parser/parser.kr`,
`semantic/semantic.kr`, `codegen/codegen.kr`, `kasm.kr`). It depends
on no C runtime, and kasm alone builds it.

---

## 0. STATE AT 20-10-2026

The compiler moves to Kron, one part per delivery (DECISIONS.md, "The
compiler moves to Kron, part by part"); from now on all development and
optimization is in Kron. Parts 1 to 5:

| Area | What |
|---|---|
| The lexer | `lexer/lexer.kr` (632 lines) with `include/tokens.kr`; `lexer/lexer.asm` is now only the door to it (the old entry names, registers kept) |
| The parser | `parser/parser.kr` and `parser_state.kr`, `parser_stmt.kr`, `parser_expr.kr`, `parser_titan.kr`, `parser_ng.kr` (6,343 lines) with `include/ast.kr`; `parser/parser.asm` (10,079 lines of assembly before) is now only its door, 179 lines |
| The semantic pass | `semantic/semantic.kr` (971 lines); `semantic/semantic.asm` (1,676 lines of assembly before) is now only its door, 135 lines |
| The code generator | `codegen/codegen.kr` and the 15 `cg_*.kr` files it imports (13,446 lines) with `include/defs.kr`; `codegen/codegen.asm` (20,559 lines of assembly before) is now only its door, 267 lines |
| The assembler | `kasm.kr` and the 5 `ks_*.kr` files it imports (4,232 lines); `kasm.asm` (8,102 lines of assembly before) is now only its door, 228 lines |
| `--module` | `kronc part.kr --module` writes `part_kr.asm`: the functions alone, no runtime, no entry; its globals carry its name; it refuses `main`, `export` and globals computed at start; `extern "kronc"` names a function of the compiler outside the part |
| The build | `KRONPARTS.bat` makes the parts in Kron again (lexer, parser, semantic pass, code generator, assembler); BUILD.bat and BOOTSTRAP.bat call it with stage1 and stage2, so the fixpoint covers them |
| kasm | a label defined twice is an error; `resb`/`resq` outside `.bss` are zeros; `1e5` in `dq` |
| Language | a global array given values keeps them (`var t: [i64; 4] = [1, 2, 3, 4];`), as data; a character Kron does not use, and a text with no closing quote, are errors with their line and column; a parameter after a `ptr<T>` one no longer takes its element width; a function of more than 250 statements no longer crashes the compiler; a hexadecimal global with an E among its digits, and a `bool` global given `true` or `false`, are right |
| Texts (20-10-2026) | a text the compiler makes -- `"$" + n`, a `"..."` given to a `text` parameter -- is lent to a function that only reads it: the literal goes as it is, the joined text is freed when the call returns (`codegen/cg_lend.kr` works out, for every function, which parameters it only reads); `a + b + c` makes one text, not three; a joined text printed or compared is freed |
| Changed (01-11-2026) | a real given to an integer parameter (of a Kron function or an `extern`), or returned from a function that returns an integer, is a compile error at the real (`x as i64` when the cut is meant; `list_set_real` and the other `_real` functions for lists); stores into an integer (`var n: i64 = x`, a field, an element) still truncate, as on 20-10; a struct as one of several results (`-> (Vec4, i64)`) is an error, it arrived as its address; `var l: i64 = f(3 as f64)` stays an i64 (the cast's type was taken for the declaration's); in std_gpu, making a mesh, shader, texture or target inside a frame or a target is an error, not a broken frame |
| Library (27-10 to 01-11-2026) | std_gpu: render targets with colour and depth (shadow maps), mipmaps made on the card, BC1 textures; Vulkan only for now. std_ogg: the Ogg container. std_vorbis: Ogg Vorbis decoded in Kron (floor 1, residues 0-2, coupling, IMDCT through an FFT, up to 8 channels), `audio_load_ogg`; checked against ffmpeg sample by sample on five files, within its print precision |
| Library (01-11-2026, second part) | std_net: UDP and `net_wait`; std_gpu: instanced drawing (`instance` inputs in KSL, Vulkan); std_task: `task_for` over every core; std_audio: pitch, low-pass, echo, synthesis, sound in space, streams, a mixer without a device; std_vorbis: `audio_stream_ogg` |
| Library (13-11-2026) | std_opus: Opus decoded in Kron, a port of libopus 1.3.1's decoder (SILK, CELT, hybrid, every frame size and packing, the transitions, concealment); every packet's final range is libopus's on 23 streams, SILK identical sample for sample; Ogg Opus files (`audio_load_opus`, `audio_stream_opus` with seeking) and raw packets with a decoder per speaker (`opus_decoder`, `opus_decode`). The compiler: a global variable and a function of the same name are an error |
| Training on the GPU (29-11-2026) | KSL: `compute(16, 16)` workgroups, `workgroup var` arrays, `barrier()`, real loops with uint counters, the uint builtins `item` `gid_x` `lid_x` `group_x` `lindex` and `item_count`, 16 buffers, `pack_half2`/`unpack_half2`. std_gpu: `gpu_buffer` (the card's own memory) moved in blocks from arrays and `slice<f32>`, halves, `gpu_buffer_copy`, `gpu_set_buffer` `gpu_dispatch` `gpu_run_bound`, batches (`gpu_batch_begin/end`: one submit, uniforms per dispatch), runs of 4294967295 items, buffers up to 4 GB, `gpu_open_compute`. std_arena: each arena its own system memory again (up to 32 GB), `slice<f32>`. The compiler: a function defined twice in a file is an error at the second, with its line; modules are found through `-I folder` and `KRON_PATH` |
| Loops, halves, XR (29-11-2026) | the code generator (codegen/cg_loop.kr): counted loops leave out their bounds checks, loops of `x[i] = ...` on real arrays run two elements at a time in SSE2 (f32 widened to f64 lanes: the same results), about 4x on an f32 axpy; cvtps2pd / cvtpd2ps in kasm, xarm (fcvtl / fcvtn in karm) and xwasm. KSL: `buffer w: half;` and `half4` (16-bit storage where the card has it, two in a uint elsewhere). std_xr: a headset through OpenXR, its runtime loaded by Kron itself, tested on Monado |
| Offsets, KSL functions, windows (29-11-2026) | loops of pairs also at `x[base + i]` (an offset the loop does not change; arrays read at another offset than written are left one at a time); KSL: functions of the shader's own, `while`, `break`, `atomic_add` of floats, `log` `tanh` `log2` `exp2` `tan` `atan` `ceil`; std_gpu: buffers to 16 GB seen through `gpu_set_buffer_range` windows; reads from the card through cached memory |
| Arrays as arguments, Unicode names, drops (30-11-2026) | a global array passed to a function goes by its address (it went as its first element: a crash); an array or a struct as the seventh argument or later is passed and read as one (the callee read a copy of one slot). Windows: std_file and std_os call the W functions with the texts' UTF-8 made UTF-16, so a name outside the code page opens, lists, renames, is the current folder and runs; the command line arrives as UTF-8 (GetCommandLineW). `file_modified(path)` and `file_modified_ms(path)`. std_window: files dropped on the window, `window_dropped()` and `window_dropped_path(i)` (WM_DROPFILES on Windows, XDND on X11). `text + i64` is a compile error (`text_from_int(n)`); the new text of a std_text maker joined by `+` is freed; error columns count string literals, reals, hex numbers and two-character operators |
| Texts freed from any function, the card's memory (30-11-2026) | a text local owns the new text of any function, not only std_text's: std_file's, std_os's and std_time's readers, and a function of the program declared `-> text` whose every return is a new text (found by the compiler, calls going round included); a new text passed straight to a function that only reads it is freed after the call; `list_free_texts(l)`; `gpu_memory_total()` and `gpu_memory_bytes()` (VK_EXT_memory_budget, Metal's working set); a type error is shown under its whole operand (`'words / 1000'`) |
| The first failure kept (30-11-2026) | a failure not yet read by `failed()` nor shown by `print_fail()` is no longer replaced by those after it: they are counted and the last one's message told after it; `text_to_int_or`, `text_to_real_or`; std_ui: a new window starts with nothing pressed, a release counts only after a press its UI saw, a button already down when the window came is not a press |
| Functions with an array parameter in the text analysis (04-12-2026) | the walk that finds what a function does with its texts read the header up to the body and gave up at a ';' -- the one in an array parameter's size, `xs: [f64; 8192]` -- so such a function was left out: its text locals owned nothing (each `text_from_real` leaked), nothing it returned was new, and a text passed to it was never lent. The ';' counts only outside brackets now |
| HTTPS (23-12-2026) | std_http: HTTP and HTTPS requests through WinHTTP (Windows) and libcurl (macOS, Linux); certificates checked by the system, redirects, timeouts, downloads to a file. The compiler is unchanged |
| Web servers, names, texts changed by functions (23-12-2026) | std_server: an HTTP server in threads (fields, forms, cookies, files with ranges and ETag, connections kept), std_tls: its https on Linux through OpenSSL; std_dns: TCP by name; std_http on the web target through the browser. Compiler: a text local given to a function of the program that changes it in place and does not keep it stays owned and is freed (it leaked), and what such a function builds counts as new |
| WebSockets (23-12-2026) | std_websocket: a client, ws and wss (libcurl on Linux and macOS, Schannel on Windows, the browser's on the web target); std_server_ws: on std_server, looked after by a few threads, with rooms; std_ws: the protocol (RFC 6455, permessage-deflate RFC 7692); std_deflate: DEFLATE both ways. Linux ARM64: the system call poll (net_wait, std_server) answered -1, since that kernel only has ppoll: translated now |
| Kernels without assembly (24-12-2026) | the processor's instructions as functions (`cpu_load_idt`, `cpu_read_cr`, `cpu_id`...), `isr` that keeps every register, with `&Name`, `isr_frame()` and `isr_error()`; arrays checked and `fail` in `--bare`; ports of 16 and 32 bits; functions as values in an image loaded anywhere; `boot` blocks called; `--target=uefi`. Run in qemu, from UEFI and from a flat image |
| Any name for a function (24-12-2026) | `bl`, `sp`, `rax`, `times`, `db`, `ExitProcess`...: a function may be called like a register, a word of the assembler or a function of Windows |
| HTTP/3 (24-12-2026) | std_quic (QUIC version 1 over UDP, with its own TLS 1.3 handshake, std_quic_tls), std_cipher (the system's cryptography: libcrypto, CNG), std_qpack; std_http3: `server_http3` for std_server; std_http3_client: `http3_get` and connections. Against Chromium and aioquic both ways, with loss and disorder, 13,000 malformed packets; Windows (wine), Linux and ARM64. Compiler: imports nest up to 16 levels |
| TLS everywhere, HTTP/2 (23-12-2026) | std_tls on Windows (Schannel, std_tls_win) and macOS (OpenSSL or LibreSSL) as on Linux; HTTP/2 for std_server (std_http2, std_hpack), chosen by ALPN: h2spec 146 of 147, one skipped; std_http and std_websocket on phones: TLS by Java on Android, by CFStream on iOS (std_phone_net), HTTP/1.1 in Kron over it (std_http_own). Libraries: PT_GNU_STACK; a thread can keep its own stack (Java wants it). macOS: fcntl's O_NONBLOCK, the timeouts and broadcast of a socket, socketpair |
| IPv6 (23-12-2026) | net_listen and std_server on both kinds of address; std_ip: addresses as texts, TCP and UDP of either kind, who is at the other end; std_dns: a name's addresses raced (RFC 8305), with a time limit. Compiler: brackets on a variable that is not an array are refused; they compiled, and wrote beside the variable |
| Files from forms, texts returned (23-12-2026) | std_multipart, in std_server over HTTP/1.1 and HTTP/2: forms with files, the long ones to disk as they come (600 MB with 20 MB of memory). Compiler: a function that returns a "..." some times and a new text others gives a new one always; a local written again and then returned frees what it had before; the paths given to std_file and what std_http is given are known to be only read. Each of these left texts behind |
| Answers in parts, events (23-12-2026) | server_begin and server_write; std_server_events: events to open pages, by number, room or all, over HTTP/1.1 and HTTP/2, none of which keeps a worker (9000 open pages: 18 MB); http_stream and std_http_events as a client, on the web target too. A connection of HTTP/2 with nothing to do keeps no worker either |
| Compression (23-12-2026) | std_gzip (gzip, gunzip, crc32); std_server compresses what gets shorter, files once, answers in parts as they go; std_http takes compressed answers on every system |
| TLS for any protocol (23-12-2026) | std_secure: client and server over a socket, STARTTLS, certificates of one's own (secure_trust), on Windows, Linux and macOS; on phones as a client. Compiler: a function that starts a thread frees its texts like any other |
| Looks for std_ui (23-12-2026) | std_ui_styles: the 13 styles of std_web drawn by Kron, in windows and on the web target, each with its letters (std_ui_fonts), light and dark; own colors, corners, scenes behind glass; tags, bars, curves, rings; ui_styles.kr shows them |
| Web pages (23-12-2026) | std_web: pages from Kron, for std_server or a file, in 13 styles (glass, newspaper, brutal, neon...) or your own colors, corners and fonts: panels, forms, tables, charts, tabs, dialogs, cards, prices, live texts; web_styles.kr shows every style, web_harbor.kr is a site with its server |
| Fixed (04-11-2026, from the engine) | a call of 7+ arguments with a call among them lost stack each time; `s.items[i]` on a list, map or slice field read the list itself and its write replaced it; task_for with hooks of other shapes no longer fails the thread check; std_net: a shared UDP port, `net_udp_try_recv`, `net_nonblocking` |
| 100% Kron (03-11-2026) | `main.asm`, `kron_all.asm`, `KRONPARTS.bat` and the `.inc` files are gone: the compiler is the Kron program `kron.kr`, built with `kronc kron.kr -o kronc.exe`; its calls into Windows are `main_os.kr` (an extern block of kernel32), its buffers `main_buf.kr`; it writes the same files, messages and exit codes as before |
| No doors left (03-11-2026) | The doors are gone: every Kron part calls the others directly, the writers' flags and xarm's state are Kron globals, the shims are `xarm_tails.kr`; `runtime/runtime.asm` and `linker/linker.asm`, which nothing called, are gone too; main.asm (380 lines) is the only assembly written by hand |
| The driver's outputs in Kron (03-11-2026) | `main_out.kr`: every output (.exe, .dll, ELF, .so, ARM64, Mach-O and dylibs with frameworks, .wasm and its page, -S), --assemble (.kbin, --pe, --krn, ARM64), the assemblers' and lowerings' errors, the import pass's door; main.asm is down to 533 lines; the same files, output and exit codes |
| No `_kr.asm` kept (03-11-2026) | BUILD.bat and BOOTSTRAP.bat make every `NAME_kr.asm` from its `NAME.kr` first with the compiler they start from; the repository keeps only the `.kr` files and the assembly written by hand |
| The driver's phases in Kron (03-11-2026) | `main_drv.kr`: the command line checked, the file and its imports, the lexer, the parser, the semantic pass, the code generator, --check, and every error report with its position, line, carets and hint; the same output and exit codes |
| main's command line in Kron (03-11-2026) | `main_cli.kr`: the input and the options, --target=, the flags, the names of the output and of the .asm, a module's tag; main.asm keeps their doors; the same files and output for 47 command lines |
| main's files and messages in Kron (02-11-2026) | `main_io.kr`: the modules read for the import pass, `imp_have`, the line map, the source line and carets under an error, `print_u64`; main.asm keeps their doors and the calls into Windows; the same messages for every program refused |
| The preprocessor in Kron (02-11-2026) | `main_pp.kr` expands `%include`, `%define` and `%macro` for kasm, xarm and xwasm; `asm_preprocess` in main.asm is its door; the compiler it builds from kron_all.asm is the same file as before |
| karm in Kron (02-11-2026) | `karm_core.kr`, `karm_alu.kr` and `karm_mem.kr` are the ARM64 assembler; `karm.asm` is their door; the same bytes for every ARM64 and macOS program and library of the suite, and arm_corpus still matches the GNU assembler |
| xwasm in Kron (02-11-2026) | `xwasm.kr` lowers the x86-64 text to the WebAssembly module, reading it with xarm.kr's reader; `xwasm.asm` is its door; the same .wasm, page and host for every program of the suite |
| xarm in Kron (01-11-2026) | `xarm.kr` lowers the x86-64 text to ARM64 text; `xarm.asm` is its door, keeps the state its reader keeps and the system call shims; the same ARM64 text for every program of the suite (Linux ARM64, macOS, libraries) and the same web output |
| Writers in Kron (01-11-2026) | `macho_writer.kr` (Mach-O for macOS and iOS: executables, dylibs, the code signature and its SHA-256) `krn_writer.kr` (the KRN container) and `web_writer.kr` (the page and host beside a .wasm) replace `macho.asm`, `krn.asm` and main.asm's `web_write_host`, which are their doors; the same bytes as before for every program of the suite |
| Fixed (20-10-2026) | a comparison of reals used as a value (`return a < b`, `f(x == 1.0)`) gave the left operand, not a bool; a real given to an integer (variable, field, element, parameter) kept its bits and an integer given to a real parameter was lost: now truncated and converted, and `var x = 2.5` is a real; `%` of reals is the remainder, bit operators on a real are an error; every `std_*.kr` compiles imported alone (std_exp, std_stats, std_vec3, std_random and std_ml did not); a function named like a register (`r8`, `eax`, `xmm9`) is refused instead of being called as the register |
| Large programs (24-12-2026) | 128 modules, 32 imports a file, 8192 functions, 1024 structs and enums, 64 MB of source and of assembly, 32 MB of machine code; every full table is an error that names it. The heap lock only with threads, list reads in one step, one-line functions computed in place (test_inline) |
| Fields that do not exist (25-12-2026) | An error with the struct and its fields, in the semantic pass; also a member its enum does not have, a field of what is no struct, and more values than fields in S { } (test_fieldname, test_field_bad) |
| Whole arrays (25-12-2026) | `a = [1, 2, 3]`, `a = b`, rows and structs in `[ ]`, in a declaration and later, to locals, globals and parameters (test_arraylit); calling an array, a struct, a real, a text, a list or a map is an error (test_callarray_bad) |
| For a system (26-12-2026) | Code and data on pages apart, `--bare=user`, `cpu_count`, `isr_reals`, `cpu_start_code` for the other processors (test_cpus), `.krn` with name and permissions, `os_start` and `os_run` without stopping the other threads (test_osthread) |
| Streams, global structs, function values (26-12-2026) | A `"..."` is a stream wherever one is expected; a global struct or array begins with its value; a call through a variable without a function fails instead of ending the program (test_streamval, test_fnempty) |
| Lists in fields, long programs, files in threads (26-12-2026) | A field `list<S>` counts, reads and returns whole elements; errors and traces name the right file past 65535 lines; std_file works in a thread whatever callbacks the program has. | `test_fieldlist`, `test_longlines`, `test_threadfile` |
| Lines inside a text, 16384 globals (26-12-2026) | A text of several lines no longer shifts the lines of what follows; 16384 globals and constants, found by a hash of the name. | `test_textlines`, `test_manyglobals` |
| Reals and pointers (26-12-2026) | NaN is unequal to everything; -0.0 keeps its sign; a real written out or read is the nearest double; `*p` and `*p = v` at the type of `p`. | `test_nan`, `test_realbits`, `test_deref` |
| Eleven registers, bytes16 and words8, ASLR (27-12-2026) | rsi, rdi and r8-r11 for locals where there are no calls; sixteen bytes per instruction; Windows programs with ASLR, DEP, a checksum and a version. | `test_registers`, `test_bytes16` |
| Aligned stack in every call to Windows (28-12-2026) | files, printing, keys, threads, locks and clocks align the stack on entry; they stopped with 0xC0000005 when called from inside an expression holding a text. | `test_stackalign` |
| Division by known numbers, early returns, u64 parameters (29-12-2026) | / and % by a constant without idiv; a first statement that only tests the parameters and returns needs no frame; a u64 parameter compares, divides and shifts as unsigned. | `test_divconst`, `test_uparam` |
| Short jumps, functions on 16, products kept over a loop (29-12-2026) | kasm writes two-byte jumps and the shorter forms NASM does; a function begins on a multiple of 16; y * W inside a loop that does not change y is made once; reals without going through the stack. | `test_hoist`, `test_nearjump`, `test_farjump` |

Still in assembly: nothing. The compiler is a Kron program (`kron.kr`),
compiled by itself (03-11-2026).

Checked: the Kron lexer gives the same tokens as the assembly one, the
Kron parser the same tree, tables and errors, the Kron semantic pass the
same errors, positions and hints, the Kron code generator the same text
byte for byte, for every target, and the Kron assembler the same bytes
(the whole compiler included) and the same errors, on every `.kr` file of
the repository and on thousands of generated files; `-S` of every test is
the same text. Tests: Windows 110 plus the debug test, Linux 109, ARM64 109,
web 105, macOS (emulated) 108, 40 refused programs (41 on Windows, with
test_imports_many_bad).

## 0b. STATE AT 18-10-2026

Since the last count (section 1), one delivery added:

| Area | What |
|---|---|
| C interop | `extern` blocks, `--lib` (.dll .so .dylib), `fn export`, `c_fn`, `c_call` |
| Phones | `--target=android`, `--target=ios`, `std_app.kr`, `templates/` (Android, iOS, React Native) |
| Language | struct values, `ptr<S>` fields, `list<S>`, generics, module names and `as`, zero-initialised locals |
| Speed | web 2-4x faster (registers as wasm locals), fewer pushes, constant shifts |
| Hardware | `std_gpu` (Vulkan, Metal, WebGPU), `std_shader` (KSL to SPIR-V, MSL, WGSL), `std_math3d`, `std_audio`, `std_gamepad`, JPEG in `std_image`, `std_json`, mouse capture and held keys in `std_window` |
| Tools | `--debug` and `std_debug.kr`; VS Code extension 0.5.0 (debugger, builds for every target); `GETTING_STARTED.md`; `GPUTESTS.bat` |

Tests: Windows 101 plus the debug test, Linux 100,
ARM64 100, web 96, macOS (emulated) 99, 35 refused programs; the GPU tests
(`tests/gpu`) pass on an RTX 3060 (Windows), Mesa's software Vulkan and
WebGPU (Dawn).

---

## 1. CODEBASE (verified line counts, 03-11-2026)

The compiler is a Kron program, 100% Kron: `kron.kr` brings in every part
(`kron_front.kr`, `kron_back.kr`) and is built like any other program,
`kronc kron.kr -o kronc.exe`. No assembly file, written by hand or made,
takes part in the build.

| File | Lines | Role |
|---|---:|---|
| `lexer/lexer.kr` | 632 | Tokenizer (with `include/tokens.kr`, 198) |
| `parser/*.kr` | 6,399 | Recursive-descent parser, AST construction (with `include/ast.kr`, 164) |
| `semantic/semantic.kr` | 971 | Semantic analysis |
| `codegen/*.kr` | 13,454 | x86-64 code emission, the runtimes, the register allocator (with `include/defs.kr`) |
| `kasm.kr`, `ks_*.kr` | 4,232 | Kron's own x86-64 assembler |
| `karm_core.kr`, `karm_alu.kr`, `karm_mem.kr` | 3,301 | Kron's own ARM64 assembler |
| `xarm.kr`, `xarm_tails.kr` | 2,393 | x86-64 text -> ARM64 text, and the system call shims appended to it |
| `xwasm.kr` | 2,576 | x86-64 text -> WebAssembly module |
| `imports.kr` | 600 | The import pass |
| `pe_writer.kr`, `elf_writer.kr`, `macho_writer.kr`, `krn_writer.kr`, `web_writer.kr` | 3,097 | The writers: PE32+, ELF, Mach-O with its signature, KRN, the page beside a .wasm |
| `main_cli.kr`, `main_drv.kr`, `main_out.kr`, `main_io.kr`, `main_pp.kr` | 2,426 | The driver: the command line, the phases and their errors, the outputs, --assemble, the preprocessor |
| `main_os.kr`, `main_buf.kr`, `include/main_defs.kr` | 335 | The calls into Windows (kernel32, through an extern block), the driver's buffers and flags (`mn_addr`), the numbers they share |
| `kron.kr`, `kron_front.kr`, `kron_back.kr` | 63 | The program: the parts it brings in, and `main` |
| `web_host.kr` | 20 | `web/kron_web.js` as one text, carried by the compiler (made by `web/make_host.kr`) |

Beside the compiler: `web/kron_web.js` (941 lines, the host of the web
target), `web/kron_serve.kr` (a web server in Kron) and 21 standard library
modules (`std_*.kr`, 11,849 lines).

## 1b. KASM — THE ASSEMBLER

Kron assembles its own output. `kasm.kr` is a two-pass x86-64 assembler that
consumes the text the code generator produces and emits machine code bytes,
removing the need for NASM.

Pass one records where every label lands; pass two emits bytes with all
references resolved.

### Verified against NASM

| Layer | Result |
|---|---|
| Integer core (26 instructions) | byte-identical, except jumps use the long form |
| SSE double precision (11 instructions) | byte-identical |
| RIP-relative data references | correct; differs only by a deliberate alignment choice |
| Flat image, code + padding + data | produced and verified |
| Data strings and qwords (`db "text",0`, `dq n`) | correct |
| `.bss` reservations (`resb`, `resq`) | tracked, not emitted |
| External symbols | recorded with their call sites for the linker |

The jump difference is a size choice, not a correctness one: `0F 84 rel32` and
`74 rel8` both branch to the same place. Implementing the short form requires
iterating the layout until addresses stabilise, since shortening one jump shifts
everything after it.

The RIP difference was measured precisely: every displacement was off by exactly
12 bytes, which is the gap between NASM's 4-byte data alignment and kasm's
16-byte alignment. The encoding itself is identical.

A worked example: for `lea rax, [rel greeting]` at offset 0x08, kasm emitted
`48 8D 05 21 00 00 00`. The instruction ends at 0x0F, the displacement is 0x21,
so the target is 0x30 — exactly where the string was placed. Calls to external
symbols emit `E8 00 00 00 00` with the site recorded, since only the linker
knows where an imported function lands.

### Not yet handled

- Short-form jumps: purely a size optimisation
- Emitting a finished executable: kasm produces the bytes and the external
  reference table, but building a PE import table from them is the linker's job

kasm covers every instruction form the code generator emits, and pe_writer
(Windows), the ELF writer (Linux) and macho (macOS) write the executables.
For hand-written flat binaries it also takes `org`, `align`, `times` with an
expression, and data whose values are expressions of labels (the boot
sector of BUILDOS.bat is assembled this way).

## 1b2. KARM — THE ARM64 ASSEMBLER

karm (`karm_core.kr`, `karm_alu.kr`, `karm_mem.kr`; `karm.asm` its door)
reads ARM64 assembly text, as kasm does for x86-64: ARM's operand
syntax, kasm's directives (`section`, `db`/`dw`/`dd`/`dq`, `resb`..`resq`,
`times`, `align`, `equ`), local labels, comments with `;` or `//`. Two passes;
the image is code, then data, then bss, at a fixed base, so every address is
final in pass two and nothing is left for a linker.

```
kronc.exe prog.s --assemble --target=linux-arm64      # AArch64 ELF, no extension
```

- About 95 instruction forms: integer arithmetic and logic (bit-mask
  immediates included), shifts, conditional select, extensions, every load and
  store addressing mode, pairs, exclusives, branches, `adr`/`adrp`/`adrl`,
  `svc`, `dmb`, and the scalar real instructions (d and s registers).
- `mov Xd, #any 64-bit value` takes one to four words; pass one records how
  many per occurrence, so a constant defined later still fits.
- **Verified:** 1523 instructions byte for byte against the GNU ARM assembler
  and linker (`arm_corpus.s`, reference in `tests\expected\arm_corpus.bin`);
  `arm_check.s` runs on ARM64 and checks constants, labels and data itself.
  `ARMTESTS.bat` runs both under QEMU. kasm assembles karm in the bootstrap.
- Also: q registers in loads and stores, `vN.16b` with mov/and/orr/eor,
  `vN.2d` with fadd/fsub/fmul/fdiv, `fcvtns`, `prfm`, `dc civac`, and reals
  in `dq` (`dq 1.5`). A data line takes any number of items; an instruction
  with more than six operands is refused instead of losing the rest.

## 1b3. XARM — KRON PROGRAMS ON ARM64

```
kronc.exe program.kr --target=linux-arm64            # AArch64 ELF
kronc.exe program.kr --target=linux-arm64 -S         # the ARM64 assembly
```

`xarm.kr` (`xarm.asm` its door) lowers the x86-64 text codegen writes for Linux to ARM64 text,
instruction by instruction, keeping the x86-64 machine (register map, an
8-byte stack in x28, the flags) so the code generator and the runtime need
nothing of their own. karm assembles the result. The whole design and why
it was chosen are in DECISIONS.md, Platforms, step 2.

- Errors name the line of the generated text, what was wrong and the
  instruction: an x86-64 form with no ARM64 lowering is refused, never
  guessed.
- Verified: LINUXTESTS' 74 programs and the four slow graphics tests, same
  output on ARM64 under QEMU as on x86-64 (`ARMTESTS.bat`).

## 1b4. XWASM — KRON PROGRAMS ON THE WEB

```
kronc.exe program.kr --target=web          # program.wasm, program.html, kron_web.js
kronc.exe program.kr --target=web -S       # the x86-64 text xwasm reads
```

`xwasm.kr` (`xwasm.asm` its door) lowers the same Linux x86-64 text to a WebAssembly module, as
xarm does for ARM64. The x86-64 machine is kept: its sixteen registers are
wasm globals (i64), the xmm registers v128 globals, the stack is in linear
memory, a code address is the index of its instruction and a slot of the
function table. Each non-local label starts a wasm function; the local
labels something jumps to are blocks of a loop with a `br_table`. The flags
are tracked at compile time by what set them. Three passes: which labels are
jumped to, where everything goes, the module.

The module imports `env.syscall` (Linux x86-64 numbering) and `env.memory`,
shared, so threads -- one instance of the module per web worker, over the
same memory -- see one memory. `.data` is a passive segment `kron_start`
copies in. `kron_thread(stack)` is the entry a thread starts at.

`web/kron_web.js` answers the calls: files (the real disk under Node.js,
folders in memory in a browser), time, memory, threads (`clone` starts a
worker, `futex` is `Atomics.wait`/`notify`), and from 1000 up the page's
canvas for `std_window`. Call 1100 answers 2: the program can tell it runs on
the web.

Verified: WEBTESTS' 90 programs give the same output under Node.js as on
Linux, threads included; in Chromium (Playwright), `std_window` and `std_ui`
programs draw, take keys, clicks and the clipboard, with and without the
COOP/COEP headers from the server.

## 1b5. MACHO — KRON PROGRAMS ON macOS

```
kronc.exe program.kr --target=macos        # an arm64 Mach-O, signed ad hoc
```

The ARM64 program xarm makes for Linux, with another shim: `__sysx` answers
each Linux call from XNU (`svc #0x80`, the macOS numbers, the flags, the
structures and the errors converted), `__mac_main` builds the stack `_start`
expects from what dyld passes, and threads are pthreads (the one import,
bound by dyld) with `__ulock_wait`/`__ulock_wake` for the futex. karm puts
the code and the data on separate 16 KB pages and records every `dq` that
holds an address; `macho.asm` writes the file: the load commands, the
rebase and bind opcodes, the symbols, and the code signature (SHA-256 of
every 4 KB page), laid out as LLVM's linker lays out its own.

Verified here: the structure with `llvm-objdump`, the signature's hashes
recomputed, and the 92 programs of the suite run, on Claude's side, under an
emulator of arm64 and of the XNU calls the shim makes, which loads the file
at a slide (rebasing tested), binds the imports and runs threads in turns.
On a Mac: `MACTESTS.bat` builds the suite, `MACTESTS.sh` runs it there.

## 1c. KRN — THE NATIVE CONTAINER

`jpx.asm` wraps the bytes kasm produced in Kron's own executable format,
specified in `KRN_FORMAT.md`. Verified end to end:

```
kronc.exe program.asm --assemble --krn   ->  program.krn
```

A produced file was checked field by field against its own header:

| Field | Value |
|---|---|
| Magic | `4A 50 58 21` = `KRN!` |
| Architecture / kind / ring | x86-64 / application / ring 3 |
| Entry, image base, stack | 0x1000, 0x400000, 0x100000 |
| Code section | declared at offset 256, 50 bytes, read+execute |
| Data section | declared at offset 320, 16 bytes, read+write |
| BSS section | reserved in memory, absent from the file |
| Signature | declared at 336, and `JSIG` found there |

Reading the bytes at the declared offsets returned exactly what kasm generated:
the function prologue at 256 and the two data values at 320.

What KRN carries that PE and ELF cannot express: the privilege ring in the
header, a capability mask, a requirement table for TITAN modules, and a
signature block that is part of the structure rather than bolted on afterwards.

The signature currently uses algorithm 1 from the specification: an FNV-1a
digest over everything preceding the block. That gives integrity — tampering is
detectable — but not authenticity, which needs a real signing key. The block
already reserves the fields for `ed25519` and post-quantum algorithms.

## 2. PIPELINE

```
source.kr -> expand -> lexer (Kron) -> parser -> AST -> semantic -> codegen -> x86-64 text
   x86-64 text -> kasm -> PE (Windows) or ELF (Linux x86-64)
   x86-64 text -> xarm -> ARM64 text -> karm -> ELF (Linux ARM64) or Mach-O (macOS)
   x86-64 text -> xwasm -> WebAssembly module (the web)
```

No external tool in any path, the compiler's own build and its tests
included: since 18-10-2026 neither NASM nor GoLink is used anywhere (see
DECISIONS.md, "Without NASM and GoLink").

```
kronc.exe app.kr                          # Windows .exe (default)
kronc.exe app.kr --target=linux           # Linux x86-64, no extension
kronc.exe app.kr --target=linux-arm64     # Linux ARM64
kronc.exe app.kr --target=macos           # macOS on Apple silicon
kronc.exe app.kr --target=web             # app.wasm + app.html + kron_web.js
kronc.exe app.kr --target=krn             # KRN, a Kron system
kronc.exe app.kr --target=bare            # flat binary, kernel
```

| Target | Code | Talks to the system through | Tested with |
|---|---|---|---|
| Windows | kasm | kernel32 (imports in the PE) | RUNTESTS |
| Linux x86-64 | kasm | `syscall`, no libc | LINUXTESTS (WSL) |
| Linux ARM64 | xarm + karm | `svc #0` through `__sysx` | ARMTESTS (QEMU) |
| macOS | xarm + karm + macho | `svc #0x80` through the macOS `__sysx`; pthread_create | MACTESTS (a Mac); an emulator on Claude's side |
| web | xwasm | `env.syscall`, answered by `kron_web.js` | WEBTESTS (Node.js); Chromium |
| krn / bare | kasm | VGA, ports | by hand |

Linux, Linux ARM64, macOS and the web run the same program, the Linux one:
`target_os()` is 2 on all four, and `syscall(n, ...)` takes the Linux x86-64
numbers on all four. Call 1100, which Linux does not have, tells them apart
(1 macOS, 2 the web): `os_name()` uses it.

**Calling convention:** parameters are passed in `rcx, rdx, r8, r9` (the
Windows x64 convention) on every target. Kron-to-Kron calls are
self-consistent everywhere; the shims are the only place that talks to
another convention (pthread_create on macOS).

---

## 3. LANGUAGE FEATURES

### Working

**Added 12-10-2026**

- `text`, `list<T>`, `map<T>` as types: `==` compares texts, `+` joins texts
  and numbers, `l[i]` and `m[key]` read and write, `for x in l`, `[a, b]`
  literals, `print` of whole collections; `var x = f()` takes f's type.
- Up to four results: `-> (T1, T2)`, `var a, b = f();`, `a, b = f();`, `_`.
- Functions as values: `fn(T) -> R` types, function names as values,
  `fn(x: T) -> R { ... }` expressions that keep copies of the variables
  they use (a record of the code and the copies, the record passed as a
  hidden last argument). Calling a function that does not exist is an error.
- Failure traces: `print_fail` names the function and line of the failure
  and every call that led there, from tables the program carries; nothing
  runs while nothing fails.
- xmm8-xmm15 in kasm and the register allocator (ten registers for reals),
  `vec4_*` four `f32` per instruction, `vec2_div`, `slice<f64>`.


**Core**
- `fn` functions with up to 4 parameters and a return value
- Nested calls in argument position: `add(triple(5), 5)`
- `var` / `const` declarations
- `if` / `else`, `while`, `loop`, `break`, `continue`, `return`
- Arithmetic (`+ - * / %`), comparison, logical operators
- `print(expr)` — decimal integer output
- Single-line (`//`) and block (`/* */`) comments
- Decimal and hexadecimal (`0x…`) literals

**Types**

| Name | Notes |
|---|---|
| `int8` `int16` `int32` `int64` | signed |
| `uint8` `uint16` `uint32` `uint64` | unsigned |
| `real32` `real64` | double precision, SSE codegen |
| `hardware_bit` | boolean |
| `utf8_stream` | string |
| `hardware_void` | no return value |

Struct fields occupy their declared width and are laid out **packed**, so a struct
mirrors the byte layout the hardware expects. Local scalar variables still occupy a
full 8-byte stack slot.

**Arrays**
```kron
var buffer: [int32; 64];
buffer[0] = 100;
var x: int32 = buffer[i];
```
Packed: each element takes its type's width (1, 2, 4 or 8 bytes; `[f32; N]`
four), in locals, globals and parameters. Every index is bounds-checked
against the declared size; an array passed to a parameter must have its
element type (semantic error kind 9).

**File-scope variables**
```kron
var counter: int32 = 100;   // outside any function

fn bump(n: int32) {
    counter = counter + n;  // persists across calls
    return counter;
}
```
Emitted as a labelled cell in `.data` and reached with `[rel __g_name]`. Arrays
and structs at file scope reserve their whole extent. No new syntax: the same
`var` declaration becomes a global purely by being outside a function.

**Floating point**
```kron
var a: real64 = 3.5;
var c: real64 = 0.0;
c = a / 1.25;
print(c);            // 2.800000
c = a * 2;           // integers are converted with cvtsi2sd
```
Whether an expression is floating point is decided statically before emitting,
so a whole subtree uses one register set: doubles live in `xmm0`, integers in
`rax`. Literals are emitted as `dq` constants and assembled by NASM. Printing
scales by 1e6 and rounds, so values print like `printf("%f")`.

**Structs**
```kron
struct Point {
    x: int32;
    y: int32;
}

var p: Point;
p.x = 10;
print(p.y);
```
Field offsets are resolved at compile time and accessed at the declared width:
a `uint8` field emits `movzx rax, byte [rbp-N]`, a `uint16` emits `mov [rbp-N], ax`.
Layout is packed, which is what hardware structures require:

```kron
struct IdtEntry {
    offset_low: uint16;    // +0
    selector: uint16;      // +2
    ist: uint8;            // +4
    type_attr: uint8;      // +5
    offset_mid: uint16;    // +6
    offset_high: uint32;   // +8
    reserved: uint32;      // +12
}                          // 16 bytes, exactly as the processor expects
```

**Pointers**
```kron
var p: int32 = &x;        // address-of
print(*p);                // dereference
*p = 99;                  // write through pointer

var base: ptr<uint32>;    // typed pointer
base = &buf;
poke32(base + 1, 200);    // + 1 advances 4 bytes, not 1
```
A `ptr<T>` variable carries the width of `T`, so `+` and `-` on it count
ELEMENTS: the compiler emits `imul rax, rax, sizeof(T)` on the offset.
Plain integer variables are never scaled.

**Hardware primitives**

| Primitive | Emits | Purpose |
|---|---|---|
| `outb(port, value)` | `out dx, al` | Write to an I/O port |
| `inb(port)` | `in al, dx` | Read from an I/O port |
| `poke(addr, value)` | `mov [rdx], rcx` | Raw 64-bit memory write |
| `peek(addr)` | `mov rax, [rax]` | Raw 64-bit memory read |
| `poke8/16/32(addr, v)` | `mov [rdx], cl/cx/ecx` | Exact-width write |
| `peek8/16/32(addr)` | `movzx` / `mov eax` | Exact-width read |
| `asm { "…"; }` | verbatim | Escape hatch for any instruction |

These are what make Kron a systems language: an IDT, a keyboard driver or a
page allocator can be written *in Kron*, without extending the compiler.

**Symbol export (interoperability)**
```kron
fn global_visible compute(x: int32) { … }
```
Emits `global compute`, making the symbol callable from any language. Also
accepted: `inter_cluster_export`. `domain_isolated` and `enclave_hidden` parse
but are not yet enforced.

### Not implemented

- Per-target calling conventions (System V vs Windows x64): only inside the
  shims.
- A function kept in a struct field cannot be called as `s.field(...)`:
  the compiler refuses it and says to call it through a variable.
- `failed();` alone as a statement: write `if failed() { }` or keep the
  value.
- Windows on macOS (`std_window`): `window_open` fails and says so.
- On the web: running other programs and sockets (std_http asks through the
  browser); files are in memory
  and each thread has its own descriptors.

---

## 4. TITAN MODULES — 31 of 31 recognized

All 31 modules parse and emit real output. They fall into two tiers.

### Tier A — semantic codegen (4 modules)

The compiler understands what the module describes and emits matching machine code.

| Module | Keyword | Emits |
|---|---|---|
| M02 Kernel Boot | `boot_sequence` | `__boot_<name>` — executable routine applying initial CPU register state |
| M04 Hardware Interrupts | `interrupt_service_routine` | `__isr_<name>` — real ISR ending in `iretq`, plus `__isrvec_<name>` |
| M08 Process Scheduler | `scheduler_domain` | config tables + `__sched_<name>_switch` context-switch routine |
| M09 Syscall Table | `syscall_table` | `__sys_<name>_table` dispatch table + `__svc_*` handlers, ending in `iretq` or `sysret` depending on the declared `mechanism` |

### Tier B — declarative capture (27 modules)

Configuration becomes exported data; code blocks become exported routines.

Emitted per module:
```
__cfg_<name>_count   : dq n
__cfg_<name>_keys    : dq ptr…   property names
__cfg_<name>_texts   : dq ptr…   values as strings
__cfg_<name>_nums    : dq n…     numeric values (0 when non-numeric)
__cfg_<name>_<block> : executable routine per code block
```

Two additional modules emit purpose-built tables instead:
- **M01 ISA Definition** (`kron_isa_dynamic`) → `__isa_<name>_opcodes` / `_names` / `_count`
- **M03 Memory Management** (`mmu_configuration`) → `__mmu_<name>_levels` (level/entry pairs)

### Block classification rule

Inside a declarative module, a nested block is **code** when either:

1. its name starts with `on_` — event handler, or
2. it carries a parameter list: `name(args) { … }` — routine

Any other block is **data**: its `key = value` pairs are captured into the tables.
This rule is uniform across all modules; there are no per-module exceptions.

### Module inventory

**Level 1 — Silicon (7)**
`kron_isa_dynamic`, `boot_sequence`, `mmu_configuration`,
`interrupt_service_routine`, `dma_channel_controller`, `hardware_driver`,
`kernel_architecture`

**Level 2 — OS ecosystem (11)**
`scheduler_domain`, `syscall_table`, `security_model`, `filesystem_volume`,
`network_kernel`, `power_manager`, `kron_hypervisor`, `package_manager`,
`executable_loader`, `living_compiler`, `human_machine_interface`

**Level 3 — Compute and simulation (6)**
`tensor_accelerator`, `neural_network`, `ai_inference_accelerator`,
`gpu_shader_pipeline`, `kron3d_context`, `physics_world_simulation`

**Level 4 — Exotic (10)**
`quantum_circuit`, `dna_storage_volume`, `photonic_tensor_core`,
`orbital_mesh_topology`, `plasma_confinement_reactor`, `nano_swarm_mesh`,
`relativistic_time_anchor`, `zero_trust_quantum_fabric`, `neuromorphic_mesh`,
`synthetic_wetware_mesh`

Plus three structural models: `execution_model`, `deployment_model`, `security_ring`.

---

## 5. DEPENDENCIES AND INTEROPERABILITY

The distinction that governs design decisions:

- **Dependency** — the compiler cannot work without something external. Avoided.
- **Interoperability** — Kron code *can* talk to others when asked. Pursued.

### Current state

| Aspect | Status |
|---|---|
| C runtime | None. No `malloc`, `printf`, `memcpy`. Only `kernel32.dll` in hosted mode |
| Freestanding output | Working — `--bare` emits code with zero externs |
| Binary formats | PE32+ (.exe, .dll), ELF64 (x86-64 and AArch64, executables and .so), Mach-O (macOS and iOS, executables and dylibs), WebAssembly, KRN |
| ABI | Follows Win64 / System V, so any language can call Kron functions |
| Symbol export | `global_visible` marks functions as externally callable |

### Remaining external dependencies

None to build: kronc assembles and links everything itself, the compiler
included. `krun.bat` boots a kernel through Multiboot1 (GRUB, or `qemu
-kernel`); `BUILDOS.bat` makes a disk image with its own 512-byte MBR, which
needs neither.

QEMU is a test machine, not a dependency.

---

## 6. WHAT UNBLOCKS THE MOST NEXT

Ordered by how much each one enables:

1. **Done 18-10-2026**: kasm and the executable writers replaced NASM and
   GoLink everywhere, tests included; the own MBR boots (BUILDOS.bat).
2. **Under way since 19-10-2026**: the compiler in Kron, part by part. The
   lexer is done.
3. **UEFI** — done 24-12-2026 (`--target=uefi`): the MBR covers BIOS machines.
4. **Parameters beyond the fourth** — the ABI requires passing them on the stack.
5. **Register allocation** — everything currently goes to the stack; this is
   where the most performance is left unclaimed.

---

## 7. DEFECTS FIXED (previously latent)

| Defect | Effect |
|---|---|
| Hex literal detection unreachable | `0x10` tokenized as `0` + `x10`; `.check_hex` was dead code |
| `outb` operand inversion | An extra `xchg` swapped port and value |
| Variable table corruption after arrays | `cg_add_var` advanced the count by N but wrote one entry, leaving garbage pointers |
| Return label ids clobbered | `emit_cstr` destroyed `rax` between `pop` and use, producing labels like `.__ret_44083450` |
| Four keywords never registered | `tensor_accelerator`, `neural_network`, `ai_inference_accelerator`, `security_ring` declared but absent from `keyword_table` |
| Call arguments discarded | Parser ran `consume_balanced_parens` on both parameter and argument lists; codegen emitted a bare `call` with no argument setup, so parameters silently received nothing |
| Float literal label id clobbered | `new_label`'s result was destroyed by an intervening `emit_cstr`, so the constant was defined under a garbage name while the load referenced the right one |
| Wrong shadow space in the expansion pass | 40 bytes instead of 32 left `rsp` misaligned at the nested `read_file` call, faulting inside `CreateFileA` |
| Generated control-flow labels reset NASM scope | `L11:` was emitted as a non-local label, so a function's `.__ret_N` was reassigned to it and every `return` after an `if`/`while` jumped to an undefined symbol. Latent until a function combined control flow with a later `return` |
| Global label placed inside a local scope | `par_type_width` was defined between `parse_type` and its own `.arr_type`, silently reassigning every following local label to a different owner and breaking ~100 jumps |
| Six integer types rejected by `parse_type` | `uint8`, `uint16`, `uint32`, `uint64`, `int8` and `int16` existed in the lexer with their own constants but were never accepted in a type position |
| Type token walked as an AST node | `cg_count_vars` recursed blindly into `AST.left`, which for struct-typed declarations holds a TOKEN pointer; it read source text as a tree and faulted. Latent because that field was always zero before |
| Fields of a global struct at offset 0 of the frame | `gq.x = 5` wrote `[rbp-0]`, the saved frame pointer: global structs now go through `lea rdx, [rel __g_NAME+OFF]` |
| f32 struct field written as eight bytes | it overwrote the next field: `movss` with `cvtsd2ss` / `cvtss2sd` now |
| Signed narrow fields zero-extended | an `i8` field holding -1 read 255 |
| `&g[i]` of a global array | the index was dropped |
| Globals known only once declared | a function using a global declared further down read it with the wrong width: globals are recorded in the pre-pass |
| `test dword [rel x], imm` in kasm | encoded as an add that wrote to `x` |
| String literals past ~1000 bytes | cut by the assemblers' line buffers: literals are written 64 bytes a line |
| `WriteFile` fifth argument in the wrong slot | `__print_int` wrote `lpOverlapped` at `[rsp+32]` *before* `sub rsp, 8`, leaving the real slot with stack garbage, and misaligned the stack at the call. Latent until argument passing dirtied that region |

---

## 8. VERIFIED EXAMPLES

**Arrays and pointers** — compiled, linked and executed:
```kron
fn main() {
    var buffer: [int32; 8];
    buffer[0] = 100;
    buffer[1] = 200;
    print(buffer[0]);   // 100
    var x: int32 = 42;
    var p: int32 = &x;
    *p = 99;
    print(x);           // 99
    return 0;
}
```

**IDT entry built in pure Kron** — a 16-byte hardware structure with 1, 2 and
4-byte fields at exact offsets:
```kron
poke16(base,      handler);   // offset low
poke16(base + 2,  0x0008);    // kernel code selector
poke8 (base + 4,  0);         // IST
poke8 (base + 5,  0x8E);      // present, ring0, interrupt gate
poke32(base + 8,  0);         // offset high
```

**Functions with parameters** — compiled, linked and executed, printing 42, 21, 123, 20:
```kron
fn add(a: int32, b: int32) {
    var result: int32 = 0;
    result = a + b;
    return result;
}

fn main() {
    print(add(10, 32));        // 42
    print(add(triple(5), 5));  // 20 — nested call in argument position
    return 0;
}
```

Calling convention: arguments arrive in `rcx`, `rdx`, `r8`, `r9`; the callee spills
them into stack slots on entry; callers reserve 32 bytes of shadow space.

**Structs** — compiled, linked and executed, printing 10, 25, 35, 300, 400, 25, 1.
The final two values confirm field independence: writing `p.x` leaves `p.y` and
`r.left` untouched.

**Packed struct layout** — compiled, linked and executed, printing
4660, 8, 142, 1, 305419896, 200, 100, 40000, 4000000, 100, 40000. The final two
confirm that writing a single-byte field leaves its byte-adjacent neighbours intact.

**Scaled pointer arithmetic** — compiled, linked and executed, printing
100, 200, 400, 100, 200, 11. A `ptr<uint32>` and a `ptr<uint8>` walk the same
buffer in 4-byte and 1-byte steps respectively, and a plain integer is unaffected.

**Floating point** — compiled, linked and executed, printing 4.750000, 2.250000,
4.375000, 2.800000, 7.000000, 8. The fourth confirms correct rounding (3.5/1.25 is
not exactly representable), the fifth mixed int/float arithmetic, and the last that
integer arithmetic is untouched.

**Dynamic memory, written in Kron** — `kron_alloc.kr` implements a bump
allocator over a static pool with a free list threaded through released blocks,
using only globals, typed pointers and sized memory access. Compiled, linked and
executed, printing 4096, 4032, 1234, 5678, 0. The last value confirms free-list
reuse: after releasing a block, the next request of the same size gets the same
address back. This is library code, not compiler code.

**Module inclusion** — `acquire_domain "file.kr";` splices another file's text
in before lexing, so a library can be written once and reused:

```kron
acquire_domain "std_mem.kr";

fn main() {
    print(str_length(a));
    return 0;
}
```
One level deep: directives inside an included file are not expanded, which keeps
the pass finite without cycle detection. An unreadable file is skipped silently.

**Standard library, written in Kron** — the `std_*.kr` modules provide memory
(`mem_copy`, `mem_set`, `mem_compare`, `mem_move`), strings (`str_length`,
`str_copy`, `str_compare`, `str_concat`, `str_find_byte`) and arithmetic
(`abs_value`, `min_value`, `max_value`, `clamp_value`, `power_of`). Verified
executing, printing 3, 0, -3, 5, 42, 19, 1024. No compiler changes were needed.

**Multiple output targets** — one source, verified producing three different
binaries: `global main` + `ExitProcess` for Windows, `global _start` + `syscall`
for Linux with no libc, and `global kmain` + `hlt` for bare metal.

**Freestanding kernel** — `--bare` output has no externs, entry point `kmain`,
VGA output, `cli`/`hlt` on exit.

Known: a function named like a word of the assembler does not build: `bl`,
`sp`, `rax` and other registers anywhere; `times`, `db`, `dq`, `equ`, `resb` on
ARM64 and macOS. Another name does.
