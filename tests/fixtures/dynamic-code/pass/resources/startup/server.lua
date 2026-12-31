-- A module loader reading the resource's own files, and functions that only sound similar.
local money = load(LoadResourceFile(GetCurrentResourceName(), 'modules/money.lua'))()

local function loadPlayer(src)
    return { id = src, cash = 0 }
end

Config = {}
function Config.load()
    Config.start = 500
end

AddEventHandler('playerJoining', function()
    local player = loadPlayer(source)
    Config.load()
    print(money.format(player.cash + Config.start))
end)
