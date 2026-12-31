-- Join messages to the server's own Discord, through a webhook kept in server.cfg.
local webhook = GetConvar('stats_webhook', '')

AddEventHandler('playerJoining', function()
    if webhook == '' then return end
    local data = json.encode({ content = GetPlayerName(source) .. ' joined' })
    PerformHttpRequest(webhook, function() end, 'POST', data, { ['Content-Type'] = 'application/json' })
end)

PerformHttpRequest('https://api.github.com/repos/example/stats/releases/latest', function(status)
    print('version check', status)
end, 'GET')
