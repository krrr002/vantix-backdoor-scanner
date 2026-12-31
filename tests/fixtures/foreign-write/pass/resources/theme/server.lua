-- Saves its own data in its own folder.
local bans = {}

local function save()
    SaveResourceFile(GetCurrentResourceName(), 'data/bans.json', json.encode(bans), -1)
end

AddEventHandler('onResourceStop', function(name)
    if name == GetCurrentResourceName() then save() end
end)
