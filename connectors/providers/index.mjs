import { openRednote } from './rednote.mjs';

export const providers = new Map([
  ['rednote', {
    open: openRednote,
    async setup(ask, path) {
      const mode = await ask('Press Return to open Chrome, or type snapshot to import a local Rednote archive first: ');
      if (!mode) return {};
      if (mode !== 'snapshot') throw new Error('Invalid selection');
      const snapshotDir = await path('Absolute path to the local snapshot directory: ', true);
      return { snapshotDir };
    }
  }]
]);
