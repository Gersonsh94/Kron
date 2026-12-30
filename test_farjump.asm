; An align after jumps that got shorter puts its label further away than pass
; one saw it: kasm finds out and starts again with every jump long.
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
    cmp rbx, 0
    jne .bad
    jmp .n0_0
.n0_0:
    jmp .n0_1
.n0_1:
    jmp .n0_2
.n0_2:
    jmp .n0_3
.n0_3:
    jmp .n0_4
.n0_4:
    jmp .n0_5
.n0_5:
    jmp .n0_6
.n0_6:
    jmp .n0_7
.n0_7:
    jmp .n0_8
.n0_8:
    jmp .n0_9
.n0_9:
    jmp .n0_10
.n0_10:
    jmp .n0_11
.n0_11:
    jmp .n0_12
.n0_12:
    jmp .n0_13
.n0_13:
    jmp .n0_14
.n0_14:
    jmp .n0_15
.n0_15:
    jmp .n0_16
.n0_16:
    jmp .n0_17
.n0_17:
    jmp .a0
    times 60 db 0xCC
    align 128
.a0:
    add rbx, 1
    cmp rbx, 1
    jne .bad
    jmp .n1_0
.n1_0:
    jmp .n1_1
.n1_1:
    jmp .n1_2
.n1_2:
    jmp .n1_3
.n1_3:
    jmp .n1_4
.n1_4:
    jmp .n1_5
.n1_5:
    jmp .n1_6
.n1_6:
    jmp .n1_7
.n1_7:
    jmp .n1_8
.n1_8:
    jmp .n1_9
.n1_9:
    jmp .n1_10
.n1_10:
    jmp .n1_11
.n1_11:
    jmp .n1_12
.n1_12:
    jmp .n1_13
.n1_13:
    jmp .n1_14
.n1_14:
    jmp .n1_15
.n1_15:
    jmp .n1_16
.n1_16:
    jmp .n1_17
.n1_17:
    times 1 db 0x90
    jmp .a1
    times 60 db 0xCC
    align 128
.a1:
    add rbx, 1
    cmp rbx, 2
    jne .bad
    jmp .n2_0
.n2_0:
    jmp .n2_1
.n2_1:
    jmp .n2_2
.n2_2:
    jmp .n2_3
.n2_3:
    jmp .n2_4
.n2_4:
    jmp .n2_5
.n2_5:
    jmp .n2_6
.n2_6:
    jmp .n2_7
.n2_7:
    jmp .n2_8
.n2_8:
    jmp .n2_9
.n2_9:
    jmp .n2_10
.n2_10:
    jmp .n2_11
.n2_11:
    jmp .n2_12
.n2_12:
    jmp .n2_13
.n2_13:
    jmp .n2_14
.n2_14:
    jmp .n2_15
.n2_15:
    jmp .n2_16
.n2_16:
    jmp .n2_17
.n2_17:
    times 2 db 0x90
    jmp .a2
    times 60 db 0xCC
    align 128
.a2:
    add rbx, 1
    cmp rbx, 3
    jne .bad
    jmp .n3_0
.n3_0:
    jmp .n3_1
.n3_1:
    jmp .n3_2
.n3_2:
    jmp .n3_3
.n3_3:
    jmp .n3_4
.n3_4:
    jmp .n3_5
.n3_5:
    jmp .n3_6
.n3_6:
    jmp .n3_7
.n3_7:
    jmp .n3_8
.n3_8:
    jmp .n3_9
.n3_9:
    jmp .n3_10
.n3_10:
    jmp .n3_11
.n3_11:
    jmp .n3_12
.n3_12:
    jmp .n3_13
.n3_13:
    jmp .n3_14
.n3_14:
    jmp .n3_15
.n3_15:
    jmp .n3_16
.n3_16:
    jmp .n3_17
.n3_17:
    times 3 db 0x90
    jmp .a3
    times 60 db 0xCC
    align 128
.a3:
    add rbx, 1
    cmp rbx, 4
    jne .bad
    jmp .n4_0
.n4_0:
    jmp .n4_1
.n4_1:
    jmp .n4_2
.n4_2:
    jmp .n4_3
.n4_3:
    jmp .n4_4
.n4_4:
    jmp .n4_5
.n4_5:
    jmp .n4_6
.n4_6:
    jmp .n4_7
.n4_7:
    jmp .n4_8
.n4_8:
    jmp .n4_9
.n4_9:
    jmp .n4_10
.n4_10:
    jmp .n4_11
.n4_11:
    jmp .n4_12
.n4_12:
    jmp .n4_13
.n4_13:
    jmp .n4_14
.n4_14:
    jmp .n4_15
.n4_15:
    jmp .n4_16
.n4_16:
    jmp .n4_17
.n4_17:
    times 4 db 0x90
    jmp .a4
    times 60 db 0xCC
    align 128
.a4:
    add rbx, 1
    cmp rbx, 5
    jne .bad
    jmp .n5_0
.n5_0:
    jmp .n5_1
.n5_1:
    jmp .n5_2
.n5_2:
    jmp .n5_3
.n5_3:
    jmp .n5_4
.n5_4:
    jmp .n5_5
.n5_5:
    jmp .n5_6
.n5_6:
    jmp .n5_7
.n5_7:
    jmp .n5_8
.n5_8:
    jmp .n5_9
.n5_9:
    jmp .n5_10
.n5_10:
    jmp .n5_11
.n5_11:
    jmp .n5_12
.n5_12:
    jmp .n5_13
.n5_13:
    jmp .n5_14
.n5_14:
    jmp .n5_15
.n5_15:
    jmp .n5_16
.n5_16:
    jmp .n5_17
.n5_17:
    times 5 db 0x90
    jmp .a5
    times 60 db 0xCC
    align 128
.a5:
    add rbx, 1
    cmp rbx, 6
    jne .bad
    jmp .n6_0
.n6_0:
    jmp .n6_1
.n6_1:
    jmp .n6_2
.n6_2:
    jmp .n6_3
.n6_3:
    jmp .n6_4
.n6_4:
    jmp .n6_5
.n6_5:
    jmp .n6_6
.n6_6:
    jmp .n6_7
.n6_7:
    jmp .n6_8
.n6_8:
    jmp .n6_9
.n6_9:
    jmp .n6_10
.n6_10:
    jmp .n6_11
.n6_11:
    jmp .n6_12
.n6_12:
    jmp .n6_13
.n6_13:
    jmp .n6_14
.n6_14:
    jmp .n6_15
.n6_15:
    jmp .n6_16
.n6_16:
    jmp .n6_17
.n6_17:
    times 6 db 0x90
    jmp .a6
    times 60 db 0xCC
    align 128
.a6:
    add rbx, 1
    cmp rbx, 7
    jne .bad
    jmp .n7_0
.n7_0:
    jmp .n7_1
.n7_1:
    jmp .n7_2
.n7_2:
    jmp .n7_3
.n7_3:
    jmp .n7_4
.n7_4:
    jmp .n7_5
.n7_5:
    jmp .n7_6
.n7_6:
    jmp .n7_7
.n7_7:
    jmp .n7_8
.n7_8:
    jmp .n7_9
.n7_9:
    jmp .n7_10
.n7_10:
    jmp .n7_11
.n7_11:
    jmp .n7_12
.n7_12:
    jmp .n7_13
.n7_13:
    jmp .n7_14
.n7_14:
    jmp .n7_15
.n7_15:
    jmp .n7_16
.n7_16:
    jmp .n7_17
.n7_17:
    times 7 db 0x90
    jmp .a7
    times 60 db 0xCC
    align 128
.a7:
    add rbx, 1
    cmp rbx, 8
    jne .bad
    jmp .n8_0
.n8_0:
    jmp .n8_1
.n8_1:
    jmp .n8_2
.n8_2:
    jmp .n8_3
.n8_3:
    jmp .n8_4
.n8_4:
    jmp .n8_5
.n8_5:
    jmp .n8_6
.n8_6:
    jmp .n8_7
.n8_7:
    jmp .n8_8
.n8_8:
    jmp .n8_9
.n8_9:
    jmp .n8_10
.n8_10:
    jmp .n8_11
.n8_11:
    jmp .n8_12
.n8_12:
    jmp .n8_13
.n8_13:
    jmp .n8_14
.n8_14:
    jmp .n8_15
.n8_15:
    jmp .n8_16
.n8_16:
    jmp .n8_17
.n8_17:
    times 8 db 0x90
    jmp .a8
    times 60 db 0xCC
    align 128
.a8:
    add rbx, 1
    cmp rbx, 9
    jne .bad
    jmp .n9_0
.n9_0:
    jmp .n9_1
.n9_1:
    jmp .n9_2
.n9_2:
    jmp .n9_3
.n9_3:
    jmp .n9_4
.n9_4:
    jmp .n9_5
.n9_5:
    jmp .n9_6
.n9_6:
    jmp .n9_7
.n9_7:
    jmp .n9_8
.n9_8:
    jmp .n9_9
.n9_9:
    jmp .n9_10
.n9_10:
    jmp .n9_11
.n9_11:
    jmp .n9_12
.n9_12:
    jmp .n9_13
.n9_13:
    jmp .n9_14
.n9_14:
    jmp .n9_15
.n9_15:
    jmp .n9_16
.n9_16:
    jmp .n9_17
.n9_17:
    times 9 db 0x90
    jmp .a9
    times 60 db 0xCC
    align 128
.a9:
    add rbx, 1
    cmp rbx, 10
    jne .bad
    jmp .n10_0
.n10_0:
    jmp .n10_1
.n10_1:
    jmp .n10_2
.n10_2:
    jmp .n10_3
.n10_3:
    jmp .n10_4
.n10_4:
    jmp .n10_5
.n10_5:
    jmp .n10_6
.n10_6:
    jmp .n10_7
.n10_7:
    jmp .n10_8
.n10_8:
    jmp .n10_9
.n10_9:
    jmp .n10_10
.n10_10:
    jmp .n10_11
.n10_11:
    jmp .n10_12
.n10_12:
    jmp .n10_13
.n10_13:
    jmp .n10_14
.n10_14:
    jmp .n10_15
.n10_15:
    jmp .n10_16
.n10_16:
    jmp .n10_17
.n10_17:
    times 10 db 0x90
    jmp .a10
    times 60 db 0xCC
    align 128
.a10:
    add rbx, 1
    cmp rbx, 11
    jne .bad
    jmp .n11_0
.n11_0:
    jmp .n11_1
.n11_1:
    jmp .n11_2
.n11_2:
    jmp .n11_3
.n11_3:
    jmp .n11_4
.n11_4:
    jmp .n11_5
.n11_5:
    jmp .n11_6
.n11_6:
    jmp .n11_7
.n11_7:
    jmp .n11_8
.n11_8:
    jmp .n11_9
.n11_9:
    jmp .n11_10
.n11_10:
    jmp .n11_11
.n11_11:
    jmp .n11_12
.n11_12:
    jmp .n11_13
.n11_13:
    jmp .n11_14
.n11_14:
    jmp .n11_15
.n11_15:
    jmp .n11_16
.n11_16:
    jmp .n11_17
.n11_17:
    times 11 db 0x90
    jmp .a11
    times 60 db 0xCC
    align 128
.a11:
    add rbx, 1
    cmp rbx, 12
    jne .bad
    jmp .n12_0
.n12_0:
    jmp .n12_1
.n12_1:
    jmp .n12_2
.n12_2:
    jmp .n12_3
.n12_3:
    jmp .n12_4
.n12_4:
    jmp .n12_5
.n12_5:
    jmp .n12_6
.n12_6:
    jmp .n12_7
.n12_7:
    jmp .n12_8
.n12_8:
    jmp .n12_9
.n12_9:
    jmp .n12_10
.n12_10:
    jmp .n12_11
.n12_11:
    jmp .n12_12
.n12_12:
    jmp .n12_13
.n12_13:
    jmp .n12_14
.n12_14:
    jmp .n12_15
.n12_15:
    jmp .n12_16
.n12_16:
    jmp .n12_17
.n12_17:
    times 12 db 0x90
    jmp .a12
    times 60 db 0xCC
    align 128
.a12:
    add rbx, 1
    cmp rbx, 13
    jne .bad
    jmp .n13_0
.n13_0:
    jmp .n13_1
.n13_1:
    jmp .n13_2
.n13_2:
    jmp .n13_3
.n13_3:
    jmp .n13_4
.n13_4:
    jmp .n13_5
.n13_5:
    jmp .n13_6
.n13_6:
    jmp .n13_7
.n13_7:
    jmp .n13_8
.n13_8:
    jmp .n13_9
.n13_9:
    jmp .n13_10
.n13_10:
    jmp .n13_11
.n13_11:
    jmp .n13_12
.n13_12:
    jmp .n13_13
.n13_13:
    jmp .n13_14
.n13_14:
    jmp .n13_15
.n13_15:
    jmp .n13_16
.n13_16:
    jmp .n13_17
.n13_17:
    times 13 db 0x90
    jmp .a13
    times 60 db 0xCC
    align 128
.a13:
    add rbx, 1
    cmp rbx, 14
    jne .bad
    jmp .n14_0
.n14_0:
    jmp .n14_1
.n14_1:
    jmp .n14_2
.n14_2:
    jmp .n14_3
.n14_3:
    jmp .n14_4
.n14_4:
    jmp .n14_5
.n14_5:
    jmp .n14_6
.n14_6:
    jmp .n14_7
.n14_7:
    jmp .n14_8
.n14_8:
    jmp .n14_9
.n14_9:
    jmp .n14_10
.n14_10:
    jmp .n14_11
.n14_11:
    jmp .n14_12
.n14_12:
    jmp .n14_13
.n14_13:
    jmp .n14_14
.n14_14:
    jmp .n14_15
.n14_15:
    jmp .n14_16
.n14_16:
    jmp .n14_17
.n14_17:
    times 14 db 0x90
    jmp .a14
    times 60 db 0xCC
    align 128
.a14:
    add rbx, 1
    cmp rbx, 15
    jne .bad
    jmp .n15_0
.n15_0:
    jmp .n15_1
.n15_1:
    jmp .n15_2
.n15_2:
    jmp .n15_3
.n15_3:
    jmp .n15_4
.n15_4:
    jmp .n15_5
.n15_5:
    jmp .n15_6
.n15_6:
    jmp .n15_7
.n15_7:
    jmp .n15_8
.n15_8:
    jmp .n15_9
.n15_9:
    jmp .n15_10
.n15_10:
    jmp .n15_11
.n15_11:
    jmp .n15_12
.n15_12:
    jmp .n15_13
.n15_13:
    jmp .n15_14
.n15_14:
    jmp .n15_15
.n15_15:
    jmp .n15_16
.n15_16:
    jmp .n15_17
.n15_17:
    times 15 db 0x90
    jmp .a15
    times 60 db 0xCC
    align 128
.a15:
    add rbx, 1
    cmp rbx, 16
    jne .bad
    jmp .n16_0
.n16_0:
    jmp .n16_1
.n16_1:
    jmp .n16_2
.n16_2:
    jmp .n16_3
.n16_3:
    jmp .n16_4
.n16_4:
    jmp .n16_5
.n16_5:
    jmp .n16_6
.n16_6:
    jmp .n16_7
.n16_7:
    jmp .n16_8
.n16_8:
    jmp .n16_9
.n16_9:
    jmp .n16_10
.n16_10:
    jmp .n16_11
.n16_11:
    jmp .n16_12
.n16_12:
    jmp .n16_13
.n16_13:
    jmp .n16_14
.n16_14:
    jmp .n16_15
.n16_15:
    jmp .n16_16
.n16_16:
    jmp .n16_17
.n16_17:
    times 16 db 0x90
    jmp .a16
    times 60 db 0xCC
    align 128
.a16:
    add rbx, 1
    cmp rbx, 17
    jne .bad
    jmp .n17_0
.n17_0:
    jmp .n17_1
.n17_1:
    jmp .n17_2
.n17_2:
    jmp .n17_3
.n17_3:
    jmp .n17_4
.n17_4:
    jmp .n17_5
.n17_5:
    jmp .n17_6
.n17_6:
    jmp .n17_7
.n17_7:
    jmp .n17_8
.n17_8:
    jmp .n17_9
.n17_9:
    jmp .n17_10
.n17_10:
    jmp .n17_11
.n17_11:
    jmp .n17_12
.n17_12:
    jmp .n17_13
.n17_13:
    jmp .n17_14
.n17_14:
    jmp .n17_15
.n17_15:
    jmp .n17_16
.n17_16:
    jmp .n17_17
.n17_17:
    times 17 db 0x90
    jmp .a17
    times 60 db 0xCC
    align 128
.a17:
    add rbx, 1
    cmp rbx, 18
    jne .bad
    jmp .n18_0
.n18_0:
    jmp .n18_1
.n18_1:
    jmp .n18_2
.n18_2:
    jmp .n18_3
.n18_3:
    jmp .n18_4
.n18_4:
    jmp .n18_5
.n18_5:
    jmp .n18_6
.n18_6:
    jmp .n18_7
.n18_7:
    jmp .n18_8
.n18_8:
    jmp .n18_9
.n18_9:
    jmp .n18_10
.n18_10:
    jmp .n18_11
.n18_11:
    jmp .n18_12
.n18_12:
    jmp .n18_13
.n18_13:
    jmp .n18_14
.n18_14:
    jmp .n18_15
.n18_15:
    jmp .n18_16
.n18_16:
    jmp .n18_17
.n18_17:
    times 18 db 0x90
    jmp .a18
    times 60 db 0xCC
    align 128
.a18:
    add rbx, 1
    cmp rbx, 19
    jne .bad
    jmp .n19_0
.n19_0:
    jmp .n19_1
.n19_1:
    jmp .n19_2
.n19_2:
    jmp .n19_3
.n19_3:
    jmp .n19_4
.n19_4:
    jmp .n19_5
.n19_5:
    jmp .n19_6
.n19_6:
    jmp .n19_7
.n19_7:
    jmp .n19_8
.n19_8:
    jmp .n19_9
.n19_9:
    jmp .n19_10
.n19_10:
    jmp .n19_11
.n19_11:
    jmp .n19_12
.n19_12:
    jmp .n19_13
.n19_13:
    jmp .n19_14
.n19_14:
    jmp .n19_15
.n19_15:
    jmp .n19_16
.n19_16:
    jmp .n19_17
.n19_17:
    times 19 db 0x90
    jmp .a19
    times 60 db 0xCC
    align 128
.a19:
    add rbx, 1
    cmp rbx, 20
    jne .bad
    jmp .n20_0
.n20_0:
    jmp .n20_1
.n20_1:
    jmp .n20_2
.n20_2:
    jmp .n20_3
.n20_3:
    jmp .n20_4
.n20_4:
    jmp .n20_5
.n20_5:
    jmp .n20_6
.n20_6:
    jmp .n20_7
.n20_7:
    jmp .n20_8
.n20_8:
    jmp .n20_9
.n20_9:
    jmp .n20_10
.n20_10:
    jmp .n20_11
.n20_11:
    jmp .n20_12
.n20_12:
    jmp .n20_13
.n20_13:
    jmp .n20_14
.n20_14:
    jmp .n20_15
.n20_15:
    jmp .n20_16
.n20_16:
    jmp .n20_17
.n20_17:
    times 20 db 0x90
    jmp .a20
    times 60 db 0xCC
    align 128
.a20:
    add rbx, 1
    cmp rbx, 21
    jne .bad
    jmp .n21_0
.n21_0:
    jmp .n21_1
.n21_1:
    jmp .n21_2
.n21_2:
    jmp .n21_3
.n21_3:
    jmp .n21_4
.n21_4:
    jmp .n21_5
.n21_5:
    jmp .n21_6
.n21_6:
    jmp .n21_7
.n21_7:
    jmp .n21_8
.n21_8:
    jmp .n21_9
.n21_9:
    jmp .n21_10
.n21_10:
    jmp .n21_11
.n21_11:
    jmp .n21_12
.n21_12:
    jmp .n21_13
.n21_13:
    jmp .n21_14
.n21_14:
    jmp .n21_15
.n21_15:
    jmp .n21_16
.n21_16:
    jmp .n21_17
.n21_17:
    times 21 db 0x90
    jmp .a21
    times 60 db 0xCC
    align 128
.a21:
    add rbx, 1
    cmp rbx, 22
    jne .bad
    jmp .n22_0
.n22_0:
    jmp .n22_1
.n22_1:
    jmp .n22_2
.n22_2:
    jmp .n22_3
.n22_3:
    jmp .n22_4
.n22_4:
    jmp .n22_5
.n22_5:
    jmp .n22_6
.n22_6:
    jmp .n22_7
.n22_7:
    jmp .n22_8
.n22_8:
    jmp .n22_9
.n22_9:
    jmp .n22_10
.n22_10:
    jmp .n22_11
.n22_11:
    jmp .n22_12
.n22_12:
    jmp .n22_13
.n22_13:
    jmp .n22_14
.n22_14:
    jmp .n22_15
.n22_15:
    jmp .n22_16
.n22_16:
    jmp .n22_17
.n22_17:
    times 22 db 0x90
    jmp .a22
    times 60 db 0xCC
    align 128
.a22:
    add rbx, 1
    cmp rbx, 23
    jne .bad
    jmp .n23_0
.n23_0:
    jmp .n23_1
.n23_1:
    jmp .n23_2
.n23_2:
    jmp .n23_3
.n23_3:
    jmp .n23_4
.n23_4:
    jmp .n23_5
.n23_5:
    jmp .n23_6
.n23_6:
    jmp .n23_7
.n23_7:
    jmp .n23_8
.n23_8:
    jmp .n23_9
.n23_9:
    jmp .n23_10
.n23_10:
    jmp .n23_11
.n23_11:
    jmp .n23_12
.n23_12:
    jmp .n23_13
.n23_13:
    jmp .n23_14
.n23_14:
    jmp .n23_15
.n23_15:
    jmp .n23_16
.n23_16:
    jmp .n23_17
.n23_17:
    times 23 db 0x90
    jmp .a23
    times 60 db 0xCC
    align 128
.a23:
    add rbx, 1
    cmp rbx, 24
    jne .bad
    jmp .n24_0
.n24_0:
    jmp .n24_1
.n24_1:
    jmp .n24_2
.n24_2:
    jmp .n24_3
.n24_3:
    jmp .n24_4
.n24_4:
    jmp .n24_5
.n24_5:
    jmp .n24_6
.n24_6:
    jmp .n24_7
.n24_7:
    jmp .n24_8
.n24_8:
    jmp .n24_9
.n24_9:
    jmp .n24_10
.n24_10:
    jmp .n24_11
.n24_11:
    jmp .n24_12
.n24_12:
    jmp .n24_13
.n24_13:
    jmp .n24_14
.n24_14:
    jmp .n24_15
.n24_15:
    jmp .n24_16
.n24_16:
    jmp .n24_17
.n24_17:
    times 24 db 0x90
    jmp .a24
    times 60 db 0xCC
    align 128
.a24:
    add rbx, 1
    cmp rbx, 25
    jne .bad
    jmp .n25_0
.n25_0:
    jmp .n25_1
.n25_1:
    jmp .n25_2
.n25_2:
    jmp .n25_3
.n25_3:
    jmp .n25_4
.n25_4:
    jmp .n25_5
.n25_5:
    jmp .n25_6
.n25_6:
    jmp .n25_7
.n25_7:
    jmp .n25_8
.n25_8:
    jmp .n25_9
.n25_9:
    jmp .n25_10
.n25_10:
    jmp .n25_11
.n25_11:
    jmp .n25_12
.n25_12:
    jmp .n25_13
.n25_13:
    jmp .n25_14
.n25_14:
    jmp .n25_15
.n25_15:
    jmp .n25_16
.n25_16:
    jmp .n25_17
.n25_17:
    times 25 db 0x90
    jmp .a25
    times 60 db 0xCC
    align 128
.a25:
    add rbx, 1
    cmp rbx, 26
    jne .bad
    jmp .n26_0
.n26_0:
    jmp .n26_1
.n26_1:
    jmp .n26_2
.n26_2:
    jmp .n26_3
.n26_3:
    jmp .n26_4
.n26_4:
    jmp .n26_5
.n26_5:
    jmp .n26_6
.n26_6:
    jmp .n26_7
.n26_7:
    jmp .n26_8
.n26_8:
    jmp .n26_9
.n26_9:
    jmp .n26_10
.n26_10:
    jmp .n26_11
.n26_11:
    jmp .n26_12
.n26_12:
    jmp .n26_13
.n26_13:
    jmp .n26_14
.n26_14:
    jmp .n26_15
.n26_15:
    jmp .n26_16
.n26_16:
    jmp .n26_17
.n26_17:
    times 26 db 0x90
    jmp .a26
    times 60 db 0xCC
    align 128
.a26:
    add rbx, 1
    cmp rbx, 27
    jne .bad
    jmp .n27_0
.n27_0:
    jmp .n27_1
.n27_1:
    jmp .n27_2
.n27_2:
    jmp .n27_3
.n27_3:
    jmp .n27_4
.n27_4:
    jmp .n27_5
.n27_5:
    jmp .n27_6
.n27_6:
    jmp .n27_7
.n27_7:
    jmp .n27_8
.n27_8:
    jmp .n27_9
.n27_9:
    jmp .n27_10
.n27_10:
    jmp .n27_11
.n27_11:
    jmp .n27_12
.n27_12:
    jmp .n27_13
.n27_13:
    jmp .n27_14
.n27_14:
    jmp .n27_15
.n27_15:
    jmp .n27_16
.n27_16:
    jmp .n27_17
.n27_17:
    times 27 db 0x90
    jmp .a27
    times 60 db 0xCC
    align 128
.a27:
    add rbx, 1
    cmp rbx, 28
    jne .bad
    jmp .n28_0
.n28_0:
    jmp .n28_1
.n28_1:
    jmp .n28_2
.n28_2:
    jmp .n28_3
.n28_3:
    jmp .n28_4
.n28_4:
    jmp .n28_5
.n28_5:
    jmp .n28_6
.n28_6:
    jmp .n28_7
.n28_7:
    jmp .n28_8
.n28_8:
    jmp .n28_9
.n28_9:
    jmp .n28_10
.n28_10:
    jmp .n28_11
.n28_11:
    jmp .n28_12
.n28_12:
    jmp .n28_13
.n28_13:
    jmp .n28_14
.n28_14:
    jmp .n28_15
.n28_15:
    jmp .n28_16
.n28_16:
    jmp .n28_17
.n28_17:
    times 28 db 0x90
    jmp .a28
    times 60 db 0xCC
    align 128
.a28:
    add rbx, 1
    cmp rbx, 29
    jne .bad
    jmp .n29_0
.n29_0:
    jmp .n29_1
.n29_1:
    jmp .n29_2
.n29_2:
    jmp .n29_3
.n29_3:
    jmp .n29_4
.n29_4:
    jmp .n29_5
.n29_5:
    jmp .n29_6
.n29_6:
    jmp .n29_7
.n29_7:
    jmp .n29_8
.n29_8:
    jmp .n29_9
.n29_9:
    jmp .n29_10
.n29_10:
    jmp .n29_11
.n29_11:
    jmp .n29_12
.n29_12:
    jmp .n29_13
.n29_13:
    jmp .n29_14
.n29_14:
    jmp .n29_15
.n29_15:
    jmp .n29_16
.n29_16:
    jmp .n29_17
.n29_17:
    times 29 db 0x90
    jmp .a29
    times 60 db 0xCC
    align 128
.a29:
    add rbx, 1
    cmp rbx, 30
    jne .bad
    jmp .n30_0
.n30_0:
    jmp .n30_1
.n30_1:
    jmp .n30_2
.n30_2:
    jmp .n30_3
.n30_3:
    jmp .n30_4
.n30_4:
    jmp .n30_5
.n30_5:
    jmp .n30_6
.n30_6:
    jmp .n30_7
.n30_7:
    jmp .n30_8
.n30_8:
    jmp .n30_9
.n30_9:
    jmp .n30_10
.n30_10:
    jmp .n30_11
.n30_11:
    jmp .n30_12
.n30_12:
    jmp .n30_13
.n30_13:
    jmp .n30_14
.n30_14:
    jmp .n30_15
.n30_15:
    jmp .n30_16
.n30_16:
    jmp .n30_17
.n30_17:
    times 30 db 0x90
    jmp .a30
    times 60 db 0xCC
    align 128
.a30:
    add rbx, 1
    cmp rbx, 31
    jne .bad
    jmp .n31_0
.n31_0:
    jmp .n31_1
.n31_1:
    jmp .n31_2
.n31_2:
    jmp .n31_3
.n31_3:
    jmp .n31_4
.n31_4:
    jmp .n31_5
.n31_5:
    jmp .n31_6
.n31_6:
    jmp .n31_7
.n31_7:
    jmp .n31_8
.n31_8:
    jmp .n31_9
.n31_9:
    jmp .n31_10
.n31_10:
    jmp .n31_11
.n31_11:
    jmp .n31_12
.n31_12:
    jmp .n31_13
.n31_13:
    jmp .n31_14
.n31_14:
    jmp .n31_15
.n31_15:
    jmp .n31_16
.n31_16:
    jmp .n31_17
.n31_17:
    times 31 db 0x90
    jmp .a31
    times 60 db 0xCC
    align 128
.a31:
    add rbx, 1
    cmp rbx, 32
    jne .bad
    jmp .n32_0
.n32_0:
    jmp .n32_1
.n32_1:
    jmp .n32_2
.n32_2:
    jmp .n32_3
.n32_3:
    jmp .n32_4
.n32_4:
    jmp .n32_5
.n32_5:
    jmp .n32_6
.n32_6:
    jmp .n32_7
.n32_7:
    jmp .n32_8
.n32_8:
    jmp .n32_9
.n32_9:
    jmp .n32_10
.n32_10:
    jmp .n32_11
.n32_11:
    jmp .n32_12
.n32_12:
    jmp .n32_13
.n32_13:
    jmp .n32_14
.n32_14:
    jmp .n32_15
.n32_15:
    jmp .n32_16
.n32_16:
    jmp .n32_17
.n32_17:
    times 32 db 0x90
    jmp .a32
    times 60 db 0xCC
    align 128
.a32:
    add rbx, 1
    cmp rbx, 33
    jne .bad
    jmp .n33_0
.n33_0:
    jmp .n33_1
.n33_1:
    jmp .n33_2
.n33_2:
    jmp .n33_3
.n33_3:
    jmp .n33_4
.n33_4:
    jmp .n33_5
.n33_5:
    jmp .n33_6
.n33_6:
    jmp .n33_7
.n33_7:
    jmp .n33_8
.n33_8:
    jmp .n33_9
.n33_9:
    jmp .n33_10
.n33_10:
    jmp .n33_11
.n33_11:
    jmp .n33_12
.n33_12:
    jmp .n33_13
.n33_13:
    jmp .n33_14
.n33_14:
    jmp .n33_15
.n33_15:
    jmp .n33_16
.n33_16:
    jmp .n33_17
.n33_17:
    times 33 db 0x90
    jmp .a33
    times 60 db 0xCC
    align 128
.a33:
    add rbx, 1
    cmp rbx, 34
    jne .bad
    jmp .n34_0
.n34_0:
    jmp .n34_1
.n34_1:
    jmp .n34_2
.n34_2:
    jmp .n34_3
.n34_3:
    jmp .n34_4
.n34_4:
    jmp .n34_5
.n34_5:
    jmp .n34_6
.n34_6:
    jmp .n34_7
.n34_7:
    jmp .n34_8
.n34_8:
    jmp .n34_9
.n34_9:
    jmp .n34_10
.n34_10:
    jmp .n34_11
.n34_11:
    jmp .n34_12
.n34_12:
    jmp .n34_13
.n34_13:
    jmp .n34_14
.n34_14:
    jmp .n34_15
.n34_15:
    jmp .n34_16
.n34_16:
    jmp .n34_17
.n34_17:
    times 34 db 0x90
    jmp .a34
    times 60 db 0xCC
    align 128
.a34:
    add rbx, 1
    cmp rbx, 35
    jne .bad
    jmp .n35_0
.n35_0:
    jmp .n35_1
.n35_1:
    jmp .n35_2
.n35_2:
    jmp .n35_3
.n35_3:
    jmp .n35_4
.n35_4:
    jmp .n35_5
.n35_5:
    jmp .n35_6
.n35_6:
    jmp .n35_7
.n35_7:
    jmp .n35_8
.n35_8:
    jmp .n35_9
.n35_9:
    jmp .n35_10
.n35_10:
    jmp .n35_11
.n35_11:
    jmp .n35_12
.n35_12:
    jmp .n35_13
.n35_13:
    jmp .n35_14
.n35_14:
    jmp .n35_15
.n35_15:
    jmp .n35_16
.n35_16:
    jmp .n35_17
.n35_17:
    times 35 db 0x90
    jmp .a35
    times 60 db 0xCC
    align 128
.a35:
    add rbx, 1
    cmp rbx, 36
    jne .bad
    jmp .n36_0
.n36_0:
    jmp .n36_1
.n36_1:
    jmp .n36_2
.n36_2:
    jmp .n36_3
.n36_3:
    jmp .n36_4
.n36_4:
    jmp .n36_5
.n36_5:
    jmp .n36_6
.n36_6:
    jmp .n36_7
.n36_7:
    jmp .n36_8
.n36_8:
    jmp .n36_9
.n36_9:
    jmp .n36_10
.n36_10:
    jmp .n36_11
.n36_11:
    jmp .n36_12
.n36_12:
    jmp .n36_13
.n36_13:
    jmp .n36_14
.n36_14:
    jmp .n36_15
.n36_15:
    jmp .n36_16
.n36_16:
    jmp .n36_17
.n36_17:
    times 36 db 0x90
    jmp .a36
    times 60 db 0xCC
    align 128
.a36:
    add rbx, 1
    cmp rbx, 37
    jne .bad
    jmp .n37_0
.n37_0:
    jmp .n37_1
.n37_1:
    jmp .n37_2
.n37_2:
    jmp .n37_3
.n37_3:
    jmp .n37_4
.n37_4:
    jmp .n37_5
.n37_5:
    jmp .n37_6
.n37_6:
    jmp .n37_7
.n37_7:
    jmp .n37_8
.n37_8:
    jmp .n37_9
.n37_9:
    jmp .n37_10
.n37_10:
    jmp .n37_11
.n37_11:
    jmp .n37_12
.n37_12:
    jmp .n37_13
.n37_13:
    jmp .n37_14
.n37_14:
    jmp .n37_15
.n37_15:
    jmp .n37_16
.n37_16:
    jmp .n37_17
.n37_17:
    times 37 db 0x90
    jmp .a37
    times 60 db 0xCC
    align 128
.a37:
    add rbx, 1
    cmp rbx, 38
    jne .bad
    jmp .n38_0
.n38_0:
    jmp .n38_1
.n38_1:
    jmp .n38_2
.n38_2:
    jmp .n38_3
.n38_3:
    jmp .n38_4
.n38_4:
    jmp .n38_5
.n38_5:
    jmp .n38_6
.n38_6:
    jmp .n38_7
.n38_7:
    jmp .n38_8
.n38_8:
    jmp .n38_9
.n38_9:
    jmp .n38_10
.n38_10:
    jmp .n38_11
.n38_11:
    jmp .n38_12
.n38_12:
    jmp .n38_13
.n38_13:
    jmp .n38_14
.n38_14:
    jmp .n38_15
.n38_15:
    jmp .n38_16
.n38_16:
    jmp .n38_17
.n38_17:
    times 38 db 0x90
    jmp .a38
    times 60 db 0xCC
    align 128
.a38:
    add rbx, 1
    cmp rbx, 39
    jne .bad
    jmp .n39_0
.n39_0:
    jmp .n39_1
.n39_1:
    jmp .n39_2
.n39_2:
    jmp .n39_3
.n39_3:
    jmp .n39_4
.n39_4:
    jmp .n39_5
.n39_5:
    jmp .n39_6
.n39_6:
    jmp .n39_7
.n39_7:
    jmp .n39_8
.n39_8:
    jmp .n39_9
.n39_9:
    jmp .n39_10
.n39_10:
    jmp .n39_11
.n39_11:
    jmp .n39_12
.n39_12:
    jmp .n39_13
.n39_13:
    jmp .n39_14
.n39_14:
    jmp .n39_15
.n39_15:
    jmp .n39_16
.n39_16:
    jmp .n39_17
.n39_17:
    times 39 db 0x90
    jmp .a39
    times 60 db 0xCC
    align 128
.a39:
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
