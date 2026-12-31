local low = false

-- Checking once a second is plenty.
CreateThread(function()
    while true do
        Wait(1000)
        low = GetEntityHealth(PlayerPedId()) < 120
    end
end)

-- Drawing has to happen every frame.
CreateThread(function()
    while true do
        Wait(0)
        if low then
            DrawMarker(1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 255, 0, 0, 120, false, false, 2, false, nil, nil, false)
        end
    end
end)

-- Waiting for the game to load something.
local model = joaat('adder')
RequestModel(model)
while not HasModelLoaded(model) do Wait(0) end
