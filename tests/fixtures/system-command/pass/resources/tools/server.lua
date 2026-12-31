-- os.time and os.date are harmless, and "execute" here is a database call.
local started = os.time()

local function uptime()
    return os.date('!%H:%M:%S', os.time() - started)
end

RegisterCommand('uptime', function()
    MySQL.execute('UPDATE stats SET checks = checks + 1 WHERE id = ?', { 1 })
    print(uptime())
end, true)
