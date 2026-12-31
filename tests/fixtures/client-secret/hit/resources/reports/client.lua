local webhook = 'https://discord.com/api/webhooks/000000000000000000/FAKE-fixture-token-not-a-real-webhook-0000000000000000000000000000'

RegisterCommand('report', function(_, args)
    TriggerServerEvent('reports:send', webhook, table.concat(args, ' '))
end, false)
