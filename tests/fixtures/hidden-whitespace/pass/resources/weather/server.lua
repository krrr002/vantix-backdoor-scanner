-- Deep indentation and aligned comments are normal.
local types = {
    CLEAR      = 1,                            -- sunny
    RAIN       = 2,                            -- wet roads
    THUNDER    = 3,                            -- lightning
}

for name, id in pairs(types) do
    if id > 1 then
        if name ~= 'RAIN' then
            if id == 3 then
                                print(name)
            end
        end
    end
end
