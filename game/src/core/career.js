// A rider owns progression. Controls, display, online identity and the one
// daily attempt stay on this device. Switching riders reloads all owners together.
const STORE = "neonpowder.careers.v1";
export function readCareers(storage) {
    try {
        const { active, count } = JSON.parse((storage ?? globalThis.localStorage).getItem(STORE));
        if (Number.isSafeInteger(count) && count >= 0 && count <= 1000 &&
            Number.isInteger(active) && active >= 0 && active <= count) return { active, count };
    } catch { /* No save yet or storage denied. */ }
    return { active: 0, count: 0 };
}
export const careers = readCareers();
export const inCareer = careers.active !== 0;
export const careerKey = (key, slot = careers.active) => slot ? key + ".career." + slot : key;

export function selectCareer(slot, storage) {
    try {
        const db = storage ?? globalThis.localStorage;
        const { count } = readCareers(db);
        const next = slot === "new" ? count + 1 : slot;
        if (!Number.isInteger(next) || next < 0 || next > 1000 || (slot !== "new" && next > count)) return false;
        db.setItem(STORE, JSON.stringify({ active: next, count: Math.max(count, next) }));
        return readCareers(db).active === next;
    } catch { return false; }
}
