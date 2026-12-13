import { describe, expect, test } from 'vitest';
import {
  inspectDevelopmentAgreement,
  RecoveryRequiredError,
} from '../../lib/development-agreement.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const asset = normalizeDescriptor({
  asset_id: 'a'.repeat(64),
  ticker: 'A',
  full_name: 'Asset',
  decimal_point: 0,
  current_supply: '20',
  total_max_supply: '100',
  hidden_supply: false,
  meta_info: '',
  owner: 'key',
  owner_eth_pub_key: '',
});
const hash = (value: string): string => value.repeat(64);
const tip = { height: '100', hash: hash('a') };
const anchor = { height: '90', hash: hash('b') };
const checkpoint = { height: '80', hash: hash('c') };
const first = {
  source_id: 'one',
  operator_id: 'alpha',
  genesis_hash: hash('d'),
  healthy: true,
  scan_started_at: '2026-01-01T00:00:10.000Z',
  scan_finished_at: '2026-01-01T00:00:20.000Z',
  tip_time: '2026-01-01T00:00:00.000Z',
  tip_before: tip,
  tip_after: tip,
  anchor_before: anchor,
  anchor_after: anchor,
  checkpoint_before: checkpoint,
  checkpoint_after: checkpoint,
  descriptors: [asset],
};
const second = { ...first, source_id: 'two', operator_id: 'beta' };
const policy = {
  trusted_genesis_hash: hash('d'),
  reference_at: '2026-01-01T00:01:00.000Z',
  max_tip_age_seconds: 120,
  max_lag: '5',
  checkpoint,
};

describe('synthetic source agreement checks', () => {
  test('returns only an internal consistency result, never VERIFIED', () => {
    expect(inspectDevelopmentAgreement(first, second, policy)).toMatchObject({
      result: 'INTERNAL_CHECKS_ONLY',
    });
  });
  test('rejects equal counts with different IDs or descriptor values', () => {
    expect(() =>
      inspectDevelopmentAgreement(
        first,
        { ...second, descriptors: [{ ...asset, asset_id: hash('e') }] },
        policy,
      ),
    ).toThrow(/disagreement/i);
    expect(() =>
      inspectDevelopmentAgreement(
        first,
        { ...second, descriptors: [{ ...asset, current_supply: '21' }] },
        policy,
      ),
    ).toThrow(/disagreement/i);
  });
  test('rejects same asserted operator, wrong network, stale tips and unstable scans', () => {
    expect(() =>
      inspectDevelopmentAgreement(first, { ...second, operator_id: 'alpha' }, policy),
    ).toThrow();
    expect(() =>
      inspectDevelopmentAgreement(first, { ...second, genesis_hash: hash('e') }, policy),
    ).toThrow();
    expect(() =>
      inspectDevelopmentAgreement(first, second, { ...policy, max_tip_age_seconds: 1 }),
    ).toThrow();
    expect(() =>
      inspectDevelopmentAgreement(
        first,
        { ...second, tip_after: { height: '101', hash: hash('e') } },
        policy,
      ),
    ).toThrow();
    expect(() =>
      inspectDevelopmentAgreement(first, { ...second, healthy: null }, policy),
    ).toThrow();
  });
  test('checkpoint mismatch or missing evidence requires recovery before comparisons', () => {
    expect(() =>
      inspectDevelopmentAgreement(first, { ...second, checkpoint_after: null }, policy),
    ).toThrow(RecoveryRequiredError);
    expect(() =>
      inspectDevelopmentAgreement(
        first,
        { ...second, checkpoint_after: { ...checkpoint, hash: hash('e') } },
        policy,
      ),
    ).toThrow(RecoveryRequiredError);
  });
});
