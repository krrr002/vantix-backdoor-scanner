local webhook = 'https://discord.com/api/webhooks/000000000000000000/FAKE-fixture-token-not-a-real-webhook-0000000000000000000000000000'

RegisterNetEvent('reports:send', function(text)
    local body = json.encode({ content = tostring(text):sub(1, 500) })
    PerformHttpRequest(webhook, function() end, 'POST', body, { ['Content-Type'] = 'application/json' })
end)
