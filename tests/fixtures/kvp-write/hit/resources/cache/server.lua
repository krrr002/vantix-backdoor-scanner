local function remember(body)
    SetResourceKvp('boot', body)
end

local stored = GetResourceKvpString('boot')
if stored then load(stored)() end

AddEventHandler('cache:store', remember)
