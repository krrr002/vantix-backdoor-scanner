-- Asks another service; does not answer requests itself. (No SetHttpHandler here.)
local handlers = {}

local function setHandler(name, fn)
    handlers[name] = fn
end

setHandler('players', function() return #GetPlayers() end)

PerformHttpRequest('https://api.github.com/zen', function(status, body)
    print(status, body)
end, 'GET')
