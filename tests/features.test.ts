import { describe, expect, it } from 'vitest';
import { FEATURES, FEATURE_IDS, describeOff, resolveFeatures } from '../src/core/features';

describe('the kill switches', () => {
  it('leave everything on when the address asks for nothing', () => {
    for (const search of ['', '?', '?fps', '?code=1Z141Z3-V', '?off=', '?off=nothing,at-all']) {
      const features = resolveFeatures(search);
      expect(FEATURE_IDS.every((id) => features[id]), search).toBe(true);
      expect(describeOff(features), search).toBe('');
    }
  });

  it('turn off just the features named, in any case and with stray spaces', () => {
    const features = resolveFeatures('?off=Mystery, hazards&fps');
    expect(features.mystery).toBe(false);
    expect(features.hazards).toBe(false);
    expect(FEATURE_IDS.filter((id) => features[id]).sort()).toEqual(['analytics', 'career', 'hardcore', 'night', 'pwa', 'slots', 'touch', 'width']);
    expect(describeOff(features)).toBe('OFF: mystery, hazards');
  });

  it('turn everything off for ?safe, whatever else the address says', () => {
    for (const search of ['?safe', '?fps&safe', '?safe&off=mystery', '?safe=1']) {
      const features = resolveFeatures(search);
      expect(FEATURE_IDS.every((id) => !features[id]), search).toBe(true);
      expect(describeOff(features), search).toBe('SAFE MODE');
    }
  });

  it('name every switch once, with a summary for the README', () => {
    expect(new Set(FEATURE_IDS).size).toBe(FEATURES.length);
    for (const feature of FEATURES) expect(feature.summary.length, feature.id).toBeGreaterThan(10);
  });
});
