local function check() end

CreateThread(function()
    while true do
        check()
        Wait(1000)
    end
end)

-- A loop that ends by itself needs no pause.
local queue = { 1, 2, 3 }
while #queue > 0 do
    table.remove(queue)
end
