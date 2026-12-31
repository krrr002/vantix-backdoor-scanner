-- Values go in as parameters; the only thing joined in is the table name from the config.
Config = { table = 'users' }

RegisterNetEvent('profiles:find', function(name)
    local src = source
    MySQL.query('SELECT * FROM ' .. Config.table .. ' WHERE name = ?', { name }, function(rows)
        TriggerClientEvent('profiles:found', src, rows)
    end)
end)
