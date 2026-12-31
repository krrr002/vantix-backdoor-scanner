RegisterCommand('givecash', function(source, args)
    local xPlayer = ESX.GetPlayerFromId(tonumber(args[1]))
    xPlayer.addMoney(tonumber(args[2]))
end, false)
