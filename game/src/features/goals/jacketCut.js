// Pattern numbers are shared with jacketSlot in char.fragment.wgsl.
// Key by item ID so a catalog reorder never changes an owned outfit.
const cuts = {
    magenta: 0, cathode: 5, lime: 3, taillight: 4, ultraviolet: 9, sodium: 6,
    aurora: 10, blackout: 11, "first-tracks": 12,
    "halflight-jacket": 3, "obergrat-jacket": 5, "murk-jacket": 4,
    "bigduvet-jacket": 12, "sundayriot-jacket": 0, "yowl-jacket": 10,
    "thirdthermos-jacket": 11, "slicks-jacket": 6, "longway-jacket": 9, "lastrun-jacket": 3,
};
export const jacketCut = (id) => cuts[id] ?? 0;
