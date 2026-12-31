local low = false

CreateThread(function()
    while true do
        Wait(0)
        low = GetEntityHealth(PlayerPedId()) < 120
    end
end)
