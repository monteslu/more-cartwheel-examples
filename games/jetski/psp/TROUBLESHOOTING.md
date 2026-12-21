# PSP checks

- Load `jetski.elf` as a PSP homebrew executable in PPSSPP. The regular
  `jetski.wasc` is a different build. Keep the ELF extension.
- When building with romdev, pass this directory as the project path so
  the builder sees the local headers. The platform id is `psp`.
- In romdev use port 0, `b` for Cross, `a` for Circle, `l` and `r` for
  shoulders. Release a button before selecting it again. Give boot a few
  frames before sending menu input.
- The camera follows the course. Steer across it, keeping red markers
  on your right and yellow ones on your left. If you hit the outer bank,
  turn back toward the channel.
