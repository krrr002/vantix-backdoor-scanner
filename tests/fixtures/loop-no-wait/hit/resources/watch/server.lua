local function check() end

CreateThread(function()
    while true do
        check()
    end
end)
