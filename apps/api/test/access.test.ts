import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMAIL, auditCount, harness, shutdown, type Harness } from './helpers';

let h: Harness;
let maya: string;
let daniel: string;
beforeAll(async () => {
  h = await harness();
  maya = h.seed.patients['Maya Thompson']!;
  daniel = h.seed.patients['Daniel Okoye']!;
});
afterAll(async () => {
  await h.close();
  await shutdown();
});

describe('role-based access', () => {
  it('front desk cannot read visit notes', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const visits = await h.get(`/patients/${maya}/visits`, token, 'Front desk check-in');
    expect(visits.status).toBe(403);

    // The record itself opens for front desk, but without clinical sections.
    const record = await h.get(`/patients/${maya}`, token, 'Front desk check-in');
    expect(record.status).toBe(200);
    expect(record.body.visits).toBeUndefined();
    expect(record.body.prescriptions).toBeUndefined();
    expect(record.body.labs).toBeUndefined();
    expect(record.body.restricted).toEqual(['visits', 'medications', 'labs']);
    expect(JSON.stringify(record.body)).not.toMatch(/metformin/i);
  });

  it('a doctor can read visit notes', async () => {
    const token = await h.login(EMAIL.siddiqui);
    const res = await h.get(`/patients/${maya}/visits`, token, 'Scheduled visit');
    expect(res.status).toBe(200);
    expect(res.body.visits.length).toBeGreaterThanOrEqual(4);
    expect(res.body.visits[0].notes).toMatch(/A1c trending down/);
  });

  it('a patient can only read their own data', async () => {
    const token = await h.login(EMAIL.maya);
    const own = await h.get(`/patients/${maya}`, token);
    expect(own.status).toBe(200);
    expect(own.body.patient.name).toBe('Maya Thompson');

    for (const path of [`/patients/${daniel}`, `/patients/${daniel}/visits`, `/patients/${daniel}/labs`, `/patients/${daniel}/prescriptions`]) {
      expect((await h.get(path, token)).status, path).toBe(403);
    }
    // Staff-only endpoints
    expect((await h.get('/patients', token)).status).toBe(403);
    expect((await h.get('/dashboard/today', token)).status).toBe(403);
    expect((await h.get('/audit-events', token)).status).toBe(403);

    // Appointment list is always narrowed to the patient, even when asking for someone else.
    const list = await h.get(`/appointments?patientId=${daniel}`, token);
    expect(list.status).toBe(200);
    expect(list.body.appointments.every((a: any) => a.patient.id === maya)).toBe(true);
  });

  it('staff reads require a reason header', async () => {
    const token = await h.login(EMAIL.siddiqui);
    const res = await h.get(`/patients/${maya}`, token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('REASON_REQUIRED');
  });

  it('only admins see the audit log and queue health', async () => {
    expect((await h.get('/audit-events', await h.login(EMAIL.siddiqui))).status).toBe(403);
    expect((await h.get('/admin/queues', await h.login(EMAIL.frontDesk))).status).toBe(403);
    expect((await h.get('/admin/queues', await h.login(EMAIL.admin))).status).toBe(200);
  });
});

describe('audit log', () => {
  it('every record read creates an audit event with user and reason', async () => {
    const token = await h.login(EMAIL.siddiqui);
    const paths: Array<[string, string]> = [
      [`/patients/${maya}`, 'patient'],
      [`/patients/${maya}/visits`, 'visit'],
      [`/patients/${maya}/prescriptions`, 'prescription'],
      [`/patients/${maya}/labs`, 'lab_result'],
    ];
    for (const [path, entity] of paths) {
      const before = await auditCount({ entity, entityId: maya, action: 'read' });
      const res = await h.get(path, token, 'Result review');
      expect(res.status, path).toBe(200);
      // Written before the response is sent, so it is visible immediately.
      expect(await auditCount({ entity, entityId: maya, action: 'read' }), path).toBe(before + 1);
    }
    const admin = await h.login(EMAIL.admin);
    const log = await h.get(`/audit-events?entityId=${maya}&entity=lab_result`, admin);
    expect(log.status).toBe(200);
    expect(log.body.events[0]).toMatchObject({ action: 'read', entity: 'lab_result', reason: 'Result review', user: { name: 'Dr. Omar Siddiqui', role: 'doctor' } });
  });

  it('a patient reading their own record is audited too', async () => {
    const before = await auditCount({ entity: 'patient', entityId: maya });
    await h.get(`/patients/${maya}`, await h.login(EMAIL.maya));
    expect(await auditCount({ entity: 'patient', entityId: maya })).toBe(before + 1);
  });

  it('denied attempts are audited', async () => {
    const before = await auditCount({ entity: 'visit', entityId: maya, action: 'denied' });
    await h.get(`/patients/${maya}/visits`, await h.login(EMAIL.frontDesk), 'Front desk check-in');
    expect(await auditCount({ entity: 'visit', entityId: maya, action: 'denied' })).toBe(before + 1);
  });

  it('changes are audited (visit note created)', async () => {
    const token = await h.login(EMAIL.siddiqui);
    const res = await h.post('/visits', token, { patientId: maya, title: 'Phone follow-up', type: 'video', notes: 'Discussed walking plan.', sign: true });
    expect(res.status).toBe(201);
    expect(await auditCount({ entity: 'visit', entityId: res.body.visit.id, action: 'create' })).toBe(1);
  });
});
