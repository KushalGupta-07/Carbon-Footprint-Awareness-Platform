const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const storage = new Map();
const document = {
  addEventListener() {},
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return {}; },
};

const context = vm.createContext({
  console,
  document,
  window: {
    devicePixelRatio: 1,
  },
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); },
  },
  performance: { now: () => 0 },
  requestAnimationFrame(callback) { callback(0); },
  IntersectionObserver: class {
    observe() {}
  },
  setTimeout,
  clearTimeout,
  Math,
  Date,
});

const appPath = path.join(__dirname, '..', 'app.js');
const appSource = fs.readFileSync(appPath, 'utf8');
vm.runInContext(
  `${appSource}\nglobalThis.ecoTrackTest = { SCHEMA, EF, State, HABITS, escapeHTML, calcTransport, calcEnergy, calcDiet, calcShopping, recalcAll, getGrade, saveState, loadState, getTodayKey, dayHasActivity };`,
  context,
  { filename: 'app.js' }
);

const {
  SCHEMA,
  State,
  HABITS,
  escapeHTML,
  calcTransport,
  calcEnergy,
  calcDiet,
  calcShopping,
  recalcAll,
  getGrade,
  saveState,
  loadState,
  getTodayKey,
  dayHasActivity,
} = context.ecoTrackTest;

function resetState() {
  State.inputs.transport = { carKm: 150, carType: 'petrol', flightHours: 2, publicPct: 20 };
  State.inputs.energy = { homeSize: 80, electricType: 'standard', heatType: 'gas' };
  State.inputs.diet = { dietType: 'omnivore', foodWaste: 'low' };
  State.inputs.shopping = { onlineOrders: 4, clothingItems: 8, recycling: 'partial' };
  State.scores = { transport: 0, energy: 0, diet: 0, shopping: 0, total: 0 };
  State.habits = {};
  State.streak = 0;
  State.bestStreak = 0;
  State.lastCheckedDate = null;
  State.calculatorDone = false;
  storage.clear();
}

test('transport calculation includes car, transit, and flight emissions', () => {
  resetState();
  const result = calcTransport({
    carKm: 100,
    carType: 'petrol',
    flightHours: 12,
    publicPct: 20,
  });

  assert.equal(result, 333);
});

test('electric vehicles reduce transport emissions compared with petrol', () => {
  resetState();
  const petrol = calcTransport({ carKm: 150, carType: 'petrol', flightHours: 0, publicPct: 0 });
  const electric = calcTransport({ carKm: 150, carType: 'ev', flightHours: 0, publicPct: 0 });

  assert.ok(electric < petrol);
});

test('energy calculation combines electricity and heating emissions', () => {
  resetState();
  assert.equal(
    calcEnergy({ homeSize: 80, electricType: 'standard', heatType: 'gas' }),
    296
  );
});

test('diet calculation applies the food-waste multiplier', () => {
  resetState();
  assert.equal(calcDiet({ dietType: 'omnivore', foodWaste: 'none' }), 100);
  assert.equal(calcDiet({ dietType: 'omnivore', foodWaste: 'low' }), 110);
  assert.equal(calcDiet({ dietType: 'omnivore', foodWaste: 'high' }), 130);
});

test('shopping calculation applies clothing, delivery, and recycling factors', () => {
  resetState();
  assert.equal(
    calcShopping({ onlineOrders: 4, clothingItems: 8, recycling: 'partial' }),
    157
  );
});

test('recalculateAll updates every category and the total', () => {
  resetState();
  recalcAll();

  assert.equal(State.scores.transport, 160);
  assert.equal(State.scores.energy, 296);
  assert.equal(State.scores.diet, 110);
  assert.equal(State.scores.shopping, 157);
  assert.equal(State.scores.total, 723);
});

test('getGrade returns the documented grade boundaries', () => {
  resetState();
  assert.equal(getGrade(199).grade, 'A+');
  assert.equal(getGrade(200).grade, 'A');
  assert.equal(getGrade(350).grade, 'B');
  assert.equal(getGrade(500).grade, 'C');
  assert.equal(getGrade(750).grade, 'D');
  assert.equal(getGrade(1100).grade, 'F');
});

test('escapeHTML prevents HTML injection', () => {
  resetState();
  assert.equal(
    escapeHTML(`<img src=x onerror="alert('x')">&`),
    '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;'
  );
});

test('schema validation restores safe defaults for invalid values', () => {
  resetState();
  assert.equal(SCHEMA.inputs.transport.carKm(-1), 150);
  assert.equal(SCHEMA.inputs.transport.carType('unknown'), 'petrol');
  assert.equal(SCHEMA.scores.total(-25), 0);
  assert.equal(SCHEMA.streak(-2), 0);
});

test('saved state round-trips through localStorage', () => {
  resetState();
  State.inputs.diet.dietType = 'vegan';
  State.scores.total = 321;
  State.calculatorDone = true;
  saveState();

  resetState();
  storage.set('ecotrack_state', JSON.stringify({
    inputs: { diet: { dietType: 'vegan', foodWaste: 'none' } },
    scores: { total: 321 },
    habits: {},
    streak: 2,
    bestStreak: 5,
    calculatorDone: true,
  }));
  loadState();

  assert.equal(State.inputs.diet.dietType, 'vegan');
  assert.equal(State.inputs.diet.foodWaste, 'none');
  assert.equal(State.scores.total, 321);
  assert.equal(State.streak, 2);
  assert.equal(State.bestStreak, 5);
  assert.equal(State.calculatorDone, true);
});

test('habit activity and known habits are represented correctly', () => {
  resetState();
  State.habits[getTodayKey()] = { walked: true };

  assert.equal(dayHasActivity(getTodayKey()), true);
  assert.ok(HABITS.length >= 10);
  assert.ok(HABITS.every(habit => typeof habit.saving === 'number'));
});
