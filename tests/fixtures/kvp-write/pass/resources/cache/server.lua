-- Saving a counter is what KVP is for.
local kills = GetResourceKvpInt('kills')

AddEventHandler('cache:kill', function()
    kills = kills + 1
    SetResourceKvpInt('kills', kills)
end)
