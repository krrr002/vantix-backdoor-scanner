fx_version 'cerulean'
game 'gta5'

name 'Vantix Backdoor Scanner'
description 'Looks for backdoors and other security problems in the scripts installed on a FiveM server'
version '0.1.0'
license 'MIT'

server_script 'resource/server.js'
client_script 'resource/client.lua'

ui_page 'resource/ui/index.html'

files {
    'resource/ui/index.html',
    'resource/ui/style.css',
    'resource/ui/app.js',
}
