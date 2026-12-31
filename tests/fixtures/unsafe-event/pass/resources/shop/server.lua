-- The server decides the price, checks the money and takes it before giving anything.
Config = { Prices = { bread = 5, water = 3 } }

RegisterNetEvent('shop:buy', function(item)
    local src = source
    local price = Config.Prices[item]
    if not price then return end
    local xPlayer = ESX.GetPlayerFromId(src)
    if xPlayer.getMoney() < price then return end
    xPlayer.removeMoney(price)
    xPlayer.addInventoryItem(item, 1)
end)

-- Moving the player's own money: they pay first, then receive the same amount.
RegisterNetEvent('shop:deposit', function(amount)
    local src = source
    amount = math.floor(tonumber(amount) or 0)
    if amount <= 0 or not exports.bank:RemoveMoney(src, 'cash', amount) then return end
    exports.bank:AddMoney(src, 'bank', amount)
end)
