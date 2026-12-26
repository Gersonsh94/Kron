; setcc on every kind of 8-bit register, and movzx from a byte or a word
; register: setcc took al whatever was written, movzx a byte of a word
bits 64
section .text
    sete al
    setne al
    setl al
    setg al
    setle al
    setge al
    setb al
    setae al
    seta al
    setbe al
    sete cl
    setne cl
    setl cl
    setg cl
    setle cl
    setge cl
    setb cl
    setae cl
    seta cl
    setbe cl
    sete dl
    setne dl
    setl dl
    setg dl
    setle dl
    setge dl
    setb dl
    setae dl
    seta dl
    setbe dl
    sete bl
    setne bl
    setl bl
    setg bl
    setle bl
    setge bl
    setb bl
    setae bl
    seta bl
    setbe bl
    sete sil
    setne sil
    setl sil
    setg sil
    setle sil
    setge sil
    setb sil
    setae sil
    seta sil
    setbe sil
    sete dil
    setne dil
    setl dil
    setg dil
    setle dil
    setge dil
    setb dil
    setae dil
    seta dil
    setbe dil
    sete r8b
    setne r8b
    setl r8b
    setg r8b
    setle r8b
    setge r8b
    setb r8b
    setae r8b
    seta r8b
    setbe r8b
    sete r9b
    setne r9b
    setl r9b
    setg r9b
    setle r9b
    setge r9b
    setb r9b
    setae r9b
    seta r9b
    setbe r9b
    sete r15b
    setne r15b
    setl r15b
    setg r15b
    setle r15b
    setge r15b
    setb r15b
    setae r15b
    seta r15b
    setbe r15b
    movzx rax, al
    movzx rax, cl
    movzx rax, sil
    movzx rax, r8b
    movzx rax, ax
    movzx rax, cx
    movzx rax, r10w
    movzx rcx, al
    movzx rcx, cl
    movzx rcx, sil
    movzx rcx, r8b
    movzx rcx, ax
    movzx rcx, cx
    movzx rcx, r10w
    movzx r9, al
    movzx r9, cl
    movzx r9, sil
    movzx r9, r8b
    movzx r9, ax
    movzx r9, cx
    movzx r9, r10w
; to a multiple of 16 bytes, which kasm fills to
    ret
    ret
    ret
    ret
    ret
    ret
    ret
    ret
    ret
    ret
    ret
    ret
