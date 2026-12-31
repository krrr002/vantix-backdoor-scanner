RegisterNetEvent('profiles:find', function(name)
    local src = source
    MySQL.query("SELECT * FROM users WHERE name = '" .. name .. "'", {}, function(rows)
        TriggerClientEvent('profiles:found', src, rows)
    end)
end)
