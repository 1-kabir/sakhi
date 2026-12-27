'use strict';

/**
 * Fictional demo seed data. One household per flow:
 *  - pregnancy
 *  - child fever
 *  - BP follow-up
 * ALL names, phone numbers and addresses are fictional demo data.
 * Every seeded row is marked is_demo = 1 or source = 'seed'.
 */

const DEMO_HOUSEHOLDS = [
  {
    id: 'hh-demo-pregnancy',
    name: '[DEMO] Sunita Devi household (pregnancy)',
    address: '[DEMO] House 1, Demo Village, Demo District',
    phone: '+919900001001',
    worker_phone: '+919900000001',
    worker_name: 'Meera (demo ASHA)',
    case_type: 'pregnancy',
    is_demo: 1,
    notes: 'Fictional demo household. Third trimester pregnancy, ANC follow-up.',
    members: [
      {
        id: 'mem-demo-pregnancy-1',
        name: '[DEMO] Sunita Devi',
        relation: 'self',
        age_years: 26,
        sex: 'female',
        is_pregnant: 1,
        notes: 'Demo: pregnant, 28 weeks (fictional).',
      },
    ],
    visit: {
      interaction_id: 'seed-visit-pregnancy-1',
      duration_seconds: 142.5,
      transcript: [
        { role: 'agent', en_text: 'Namaste, this is Sakhi. Are you the ASHA worker for this household?', indic_text: null },
        { role: 'user', en_text: 'Yes, I am Meera. I am visiting Sunita for her pregnancy check.', indic_text: null },
        { role: 'agent', en_text: 'Any danger signs like bleeding, fits or severe headache?', indic_text: null },
        { role: 'user', en_text: 'No, she is fine. No swelling, baby is moving normally.', indic_text: null },
      ],
      summary: {
        case_type: 'pregnancy',
        summary_text: '[DEMO] ANC visit for Sunita Devi at 28 weeks. No danger signs reported. Counselled on nutrition, rest and delivery preparedness. Next ANC review planned.',
        observations: {
          convulsions: false,
          vaginal_bleeding: false,
          severe_headache_blurred_vision: false,
          swelling_face_hands: false,
          reduced_fetal_movement: false,
          high_fever: false,
        },
        red_flags_hit: [],
        disposition: 'follow_up_scheduled',
        follow_up_date_offset: 3,
        status: 'final',
      },
    },
  },
  {
    id: 'hh-demo-child-fever',
    name: '[DEMO] Rohan household (child fever)',
    address: '[DEMO] House 2, Demo Village, Demo District',
    phone: '+919900001002',
    worker_phone: '+919900000002',
    worker_name: 'Farida (demo ASHA)',
    case_type: 'child_fever',
    is_demo: 1,
    notes: 'Fictional demo household. Child under five with fever, day 2.',
    members: [
      {
        id: 'mem-demo-child-1',
        name: '[DEMO] Rohan',
        relation: 'child',
        age_years: 3,
        sex: 'male',
        is_pregnant: 0,
        notes: 'Demo: child, 36 months (fictional).',
      },
      {
        id: 'mem-demo-child-2',
        name: '[DEMO] Kavita',
        relation: 'mother',
        age_years: 29,
        sex: 'female',
        is_pregnant: 0,
        notes: 'Demo: mother (fictional).',
      },
    ],
    visit: {
      interaction_id: 'seed-visit-child-fever-1',
      duration_seconds: 128.0,
      transcript: [
        { role: 'agent', en_text: 'Namaste, this is Sakhi. Tell me about the child today.', indic_text: null },
        { role: 'user', en_text: 'Rohan has fever for two days. He is drinking water and eating a little.', indic_text: null },
        { role: 'agent', en_text: 'Is he able to drink, or does he vomit everything? Any fits?', indic_text: null },
        { role: 'user', en_text: 'No fits. He drinks OK, no vomiting. Breathing looks normal.', indic_text: null },
      ],
      summary: {
        case_type: 'child_fever',
        summary_text: '[DEMO] Child Rohan, 3 years, fever for 2 days. No general danger signs, no fast breathing, no chest indrawing. Advised home care, fluids and follow-up tomorrow.',
        observations: {
          age_months: 36,
          convulsions: false,
          not_able_to_drink: false,
          vomits_everything: false,
          lethargic_unconscious: false,
          chest_indrawing: false,
          difficulty_breathing: false,
          fever_days: 2,
          resp_rate: 28,
        },
        red_flags_hit: [],
        disposition: 'follow_up_scheduled',
        follow_up_date_offset: 0,
        status: 'final',
      },
    },
  },
  {
    id: 'hh-demo-bp',
    name: '[DEMO] Ramesh household (BP follow-up)',
    address: '[DEMO] House 3, Demo Village, Demo District',
    phone: '+919900001003',
    worker_phone: '+919900000003',
    worker_name: 'Anjali (demo ASHA)',
    case_type: 'bp_followup',
    is_demo: 1,
    notes: 'Fictional demo household. Adult on hypertension treatment, BP follow-up.',
    members: [
      {
        id: 'mem-demo-bp-1',
        name: '[DEMO] Ramesh Kumar',
        relation: 'self',
        age_years: 54,
        sex: 'male',
        is_pregnant: 0,
        notes: 'Demo: known hypertension, on treatment (fictional).',
      },
    ],
    visit: {
      interaction_id: 'seed-visit-bp-1',
      duration_seconds: 115.0,
      transcript: [
        { role: 'agent', en_text: 'Namaste, this is Sakhi. What is the blood pressure reading today?', indic_text: null },
        { role: 'user', en_text: 'Systolic 150, diastolic 95. He takes his tablets daily.', indic_text: null },
        { role: 'agent', en_text: 'Any severe headache, blurred vision or chest pain?', indic_text: null },
        { role: 'user', en_text: 'No headache, no chest pain, no blurred vision.', indic_text: null },
      ],
      summary: {
        case_type: 'bp_followup',
        summary_text: '[DEMO] BP follow-up for Ramesh Kumar. BP 150/95 mmHg, above target. No warning symptoms. Referred to PHC for review of treatment.',
        observations: {
          bp_systolic: 150,
          bp_diastolic: 95,
          severe_headache: false,
          blurred_vision: false,
          chest_pain: false,
          breathlessness: false,
          convulsions: false,
        },
        red_flags_hit: ['bp_systolic_140', 'bp_diastolic_90'],
        disposition: 'referred_phc',
        follow_up_date_offset: -2,
        status: 'final',
      },
    },
  },
];

function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(baseDate, days) {
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function seedDemoData(db, now = new Date()) {
  const today = isoDay(now);
  const insertHousehold = db.prepare(`
    INSERT OR IGNORE INTO households (id, name, address, phone, worker_phone, worker_name, case_type, is_demo, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMember = db.prepare(`
    INSERT OR IGNORE INTO members (id, household_id, name, relation, age_years, sex, is_pregnant, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertVisit = db.prepare(`
    INSERT OR IGNORE INTO visits
      (interaction_id, household_id, worker_phone, worker_name, user_phone_number, agent_phone_number,
       case_type, status, source, duration_seconds, started_at, ended_at, raw_transcript, raw_payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', 'seed', ?, ?, ?, ?, ?)
  `);
  const insertSummary = db.prepare(`
    INSERT OR IGNORE INTO summaries
      (visit_id, household_id, case_type, summary_text, observations, red_flags_hit, disposition, follow_up_date, status, pending_reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `);
  const insertFollowUp = db.prepare(`
    INSERT OR IGNORE INTO follow_ups (household_id, visit_id, due_date, reason, status)
    VALUES (?, ?, ?, ?, 'pending')
  `);

  for (const hh of DEMO_HOUSEHOLDS) {
    insertHousehold.run(hh.id, hh.name, hh.address, hh.phone, hh.worker_phone, hh.worker_name, hh.case_type, hh.is_demo, hh.notes);
    for (const m of hh.members) {
      insertMember.run(m.id, hh.id, m.name, m.relation, m.age_years, m.sex, m.is_pregnant, m.notes);
    }

    const existingVisit = db.prepare('SELECT id FROM visits WHERE interaction_id = ?').get(hh.visit.interaction_id);
    if (existingVisit) continue;

    const startedAt = `${today}T08:30:00.000Z`;
    const endedAt = `${today}T08:32:30.000Z`;
    const workerPhone = hh.worker_phone;
    const info = insertVisit.run(
      hh.visit.interaction_id,
      hh.id,
      workerPhone,
      hh.worker_name,
      workerPhone,
      '+918000000000',
      hh.case_type,
      hh.visit.duration_seconds,
      startedAt,
      endedAt,
      JSON.stringify(hh.visit.transcript),
      JSON.stringify({ seeded: true, demo: true })
    );
    const visitId = Number(info.lastInsertRowid);
    const s = hh.visit.summary;
    const followUpDate = isoDay(addDays(now, s.follow_up_date_offset));
    insertSummary.run(
      visitId,
      hh.id,
      s.case_type,
      s.summary_text,
      JSON.stringify(s.observations),
      JSON.stringify(s.red_flags_hit),
      s.disposition,
      followUpDate,
      s.status
    );
    insertFollowUp.run(hh.id, visitId, followUpDate, s.summary_text);
  }
}

module.exports = { seedDemoData, DEMO_HOUSEHOLDS };
