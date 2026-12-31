-- Restricted: only those granted "command.givecash" can run it.
RegisterCommand('givecash', function(source, args)
    local xPlayer = ESX.GetPlayerFromId(tonumber(args[1]))
    xPlayer.addMoney(tonumber(args[2]))
end, true)

-- Unrestricted, but it checks the permission itself.
RegisterCommand('heal', function(source, args)
    if not IsPlayerAceAllowed(source, 'admin.heal') then return end
    TriggerClientEvent('admin:heal', tonumber(args[1]) or source)
end, false)
