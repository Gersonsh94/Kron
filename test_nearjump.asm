; Jumps of two bytes and of six (ks_jump): ahead and behind, at every distance
; around the limit. A block adds one when its jumps land where they should.
; It is written by a script; the distances are what matters.
default rel
global main
extern ExitProcess
extern GetStdHandle
extern WriteFile
section .data
ok: db "every jump landed", 10
no: db "a jump went astray", 10
section .bss
written: resq 1
section .text
main:
    push rbp
    mov rbp, rsp
    sub rsp, 48
    mov rbx, 0
    mov rcx, 0
    jmp .f116
    times 116 db 0xCC
.f116:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f117
    times 117 db 0xCC
.f117:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f118
    times 118 db 0xCC
.f118:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f119
    times 119 db 0xCC
.f119:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f120
    times 120 db 0xCC
.f120:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f121
    times 121 db 0xCC
.f121:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f122
    times 122 db 0xCC
.f122:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f123
    times 123 db 0xCC
.f123:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f124
    times 124 db 0xCC
.f124:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f125
    times 125 db 0xCC
.f125:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f126
    times 126 db 0xCC
.f126:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f127
    times 127 db 0xCC
.f127:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f128
    times 128 db 0xCC
.f128:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f129
    times 129 db 0xCC
.f129:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f130
    times 130 db 0xCC
.f130:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f131
    times 131 db 0xCC
.f131:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f132
    times 132 db 0xCC
.f132:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f133
    times 133 db 0xCC
.f133:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f134
    times 134 db 0xCC
.f134:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
    jmp .f135
    times 135 db 0xCC
.f135:
    cmp rcx, 0
    jne .bad
    add rbx, 1
    mov rcx, 0
.b116:
    add rcx, 1
    cmp rcx, 2
    je .e116
    jmp .o116
    times 96 db 0xCC
.o116:
    cmp rcx, 1
    je .b116
.e116:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b117:
    add rcx, 1
    cmp rcx, 2
    je .e117
    jmp .o117
    times 97 db 0xCC
.o117:
    cmp rcx, 1
    je .b117
.e117:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b118:
    add rcx, 1
    cmp rcx, 2
    je .e118
    jmp .o118
    times 98 db 0xCC
.o118:
    cmp rcx, 1
    je .b118
.e118:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b119:
    add rcx, 1
    cmp rcx, 2
    je .e119
    jmp .o119
    times 99 db 0xCC
.o119:
    cmp rcx, 1
    je .b119
.e119:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b120:
    add rcx, 1
    cmp rcx, 2
    je .e120
    jmp .o120
    times 100 db 0xCC
.o120:
    cmp rcx, 1
    je .b120
.e120:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b121:
    add rcx, 1
    cmp rcx, 2
    je .e121
    jmp .o121
    times 101 db 0xCC
.o121:
    cmp rcx, 1
    je .b121
.e121:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b122:
    add rcx, 1
    cmp rcx, 2
    je .e122
    jmp .o122
    times 102 db 0xCC
.o122:
    cmp rcx, 1
    je .b122
.e122:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b123:
    add rcx, 1
    cmp rcx, 2
    je .e123
    jmp .o123
    times 103 db 0xCC
.o123:
    cmp rcx, 1
    je .b123
.e123:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b124:
    add rcx, 1
    cmp rcx, 2
    je .e124
    jmp .o124
    times 104 db 0xCC
.o124:
    cmp rcx, 1
    je .b124
.e124:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b125:
    add rcx, 1
    cmp rcx, 2
    je .e125
    jmp .o125
    times 105 db 0xCC
.o125:
    cmp rcx, 1
    je .b125
.e125:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b126:
    add rcx, 1
    cmp rcx, 2
    je .e126
    jmp .o126
    times 106 db 0xCC
.o126:
    cmp rcx, 1
    je .b126
.e126:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b127:
    add rcx, 1
    cmp rcx, 2
    je .e127
    jmp .o127
    times 107 db 0xCC
.o127:
    cmp rcx, 1
    je .b127
.e127:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b128:
    add rcx, 1
    cmp rcx, 2
    je .e128
    jmp .o128
    times 108 db 0xCC
.o128:
    cmp rcx, 1
    je .b128
.e128:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b129:
    add rcx, 1
    cmp rcx, 2
    je .e129
    jmp .o129
    times 109 db 0xCC
.o129:
    cmp rcx, 1
    je .b129
.e129:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b130:
    add rcx, 1
    cmp rcx, 2
    je .e130
    jmp .o130
    times 110 db 0xCC
.o130:
    cmp rcx, 1
    je .b130
.e130:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b131:
    add rcx, 1
    cmp rcx, 2
    je .e131
    jmp .o131
    times 111 db 0xCC
.o131:
    cmp rcx, 1
    je .b131
.e131:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b132:
    add rcx, 1
    cmp rcx, 2
    je .e132
    jmp .o132
    times 112 db 0xCC
.o132:
    cmp rcx, 1
    je .b132
.e132:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b133:
    add rcx, 1
    cmp rcx, 2
    je .e133
    jmp .o133
    times 113 db 0xCC
.o133:
    cmp rcx, 1
    je .b133
.e133:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b134:
    add rcx, 1
    cmp rcx, 2
    je .e134
    jmp .o134
    times 114 db 0xCC
.o134:
    cmp rcx, 1
    je .b134
.e134:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    mov rcx, 0
.b135:
    add rcx, 1
    cmp rcx, 2
    je .e135
    jmp .o135
    times 115 db 0xCC
.o135:
    cmp rcx, 1
    je .b135
.e135:
    cmp rcx, 2
    jne .bad
    add rbx, 1
    lea r12, [rel ok]
    mov r13, 18
    cmp rbx, 40
    je .say
.bad:
    lea r12, [rel no]
    mov r13, 19
.say:
    mov rcx, -11
    call GetStdHandle
    mov rcx, rax
    mov rdx, r12
    mov r8, r13
    lea r9, [rel written]
    mov qword [rsp+32], 0
    call WriteFile
    xor rcx, rcx
    call ExitProcess
