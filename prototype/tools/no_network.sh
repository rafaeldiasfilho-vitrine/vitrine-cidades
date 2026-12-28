#!/bin/sh
# Roda um comando num espaço de rede sem nenhuma interface externa (só o laço local). Precisa de root no Linux.
#   tools/no_network.sh node tools/profile_gate_flow.js
exec unshare -n sh -c 'python3 -c "import fcntl,socket,struct; fcntl.ioctl(socket.socket(), 0x8914, struct.pack(\"16sH\", b\"lo\", 0x41))" && exec env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy "$@"' sh "$@"
