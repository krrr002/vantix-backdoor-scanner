-- The client says how much it has earned and the server believes it.
RegisterNetEvent('shop:reward', function(amount)
    local xPlayer = ESX.GetPlayerFromId(source)
    xPlayer.addMoney(amount)
end)

-- The same mistake behind the resource's own helper.
local handlers = {}
local function Register(name, fn) handlers[name] = fn end
RegisterNetEvent('shop:call', function(name, ...)
    if handlers[name] then handlers[name](source, ...) end
end)

Register('sellFish', function(src, count, price)
    exports.bank:AddMoney(src, count * price)
end)
