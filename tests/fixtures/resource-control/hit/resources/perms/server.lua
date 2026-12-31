-- Switches another resource off as soon as it starts.
AddEventHandler('onResourceStart', function(name)
    if name == 'anticheat' then
        StopResource(name)
    end
end)
