-- SetPlayerCullingRadius was replaced by routing buckets and state bags.
AddEventHandler('playerJoining', function()
    SetPlayerRoutingBucket(source, 0)
end)
