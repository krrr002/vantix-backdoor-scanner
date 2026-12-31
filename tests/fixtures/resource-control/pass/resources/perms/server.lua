-- Looks at other resources without touching them.
local function ready(name)
    return GetResourceState(name) == 'started'
end

AddEventHandler('onResourceStart', function(name)
    if name == GetCurrentResourceName() and not ready('chat') then
        print('chat is not running')
    end
end)
