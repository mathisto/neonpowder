import { test } from "node:test";
import assert from "node:assert/strict";
import { readCareers, selectCareer, careerKey } from "./career.js";

test("riders keep separate progress and returning to the original never recycles an existing slot", () => {
    const values = new Map([["gear", "old"]]);
    const db = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) };
    assert.equal(selectCareer(1, db), false);
    assert.ok(selectCareer("new", db));
    db.setItem(careerKey("gear", readCareers(db).active), "first");
    assert.ok(selectCareer(0, db));
    assert.ok(selectCareer("new", db));
    assert.deepEqual(readCareers(db), { active: 2, count: 2 });
    assert.equal(db.getItem(careerKey("gear", 2)), undefined);
    assert.equal(db.getItem(careerKey("gear", 1)), "first");
    assert.equal(db.getItem(careerKey("gear", 0)), "old");
});

test("blocked saves cannot falsely report a new rider", () => {
    const denied = { getItem() { throw Error("blocked"); }, setItem() { throw Error("blocked"); } };
    assert.deepEqual(readCareers(denied), { active: 0, count: 0 });
    assert.equal(selectCareer("new", denied), false);
    assert.equal(selectCareer("new", { getItem: () => null, setItem() {} }), false);
});
