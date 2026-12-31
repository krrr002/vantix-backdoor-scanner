-- The client only says what happened; the address stays on the server.
local logo = 'https://cdn.example.invalid/logo.png'

RegisterCommand('report', function(_, args)
    TriggerServerEvent('reports:send', table.concat(args, ' '))
end, false)

print(logo)
