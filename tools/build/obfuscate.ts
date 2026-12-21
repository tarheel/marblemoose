import type { Plugin } from 'vite';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { SIGNS, OWN_SIGNS, SIGN_WEIGHT } from '../../src/core/signs';

/**
 * Scrambles the game's own code in the built site (`npm run build`), so the text players see (creature signs,
 * Marblebot's lines and so on) and the game's logic are not readable in the shipped JavaScript. Dev server and tests
 * are untouched. Library code (three.js, Rapier) goes in its own `vendor` chunk and is left alone: it is public anyway,
 * and scrambling it would only slow the game.
 *
 * Settings are the light ones: names mangled and every string moved into a shuffled, base64-encoded table. Nothing
 * that costs speed in the per-frame code (no control-flow flattening, no dead code, no self-defending or debugger
 * traps). The repository on GitHub is public, so the source itself stays readable there.
 */
export function obfuscate(): Plugin {
  return {
    name: 'marblemoose-obfuscate',
    apply: 'build',
    renderChunk(code, chunk) {
      if (chunk.name === 'vendor') return null;
      const out = JavaScriptObfuscator.obfuscate(code, {
        target: 'browser',
        sourceMap: false,
        compact: true,
        identifierNamesGenerator: 'mangled-shuffled',
        renameGlobals: false,       // chunk imports and exports keep their names
        stringArray: true,
        stringArrayThreshold: 1,
        // Left as they are: the bundler's chunk-name placeholders (`./meadow-!~{006}~.js`, filled in after this step)
        // and Vite's own markers; encoding them breaks the lazy-loaded scenery files.
        reservedStrings: ['!~\\{[0-9a-zA-Z_$]+\\}~', '__VITE'],
        stringArrayEncoding: ['base64'],
        stringArrayRotate: true,
        stringArrayShuffle: true,
        stringArrayIndexShift: true,
        stringArrayWrappersCount: 1,
        stringArrayWrappersType: 'variable',
        splitStrings: false,
        controlFlowFlattening: false,
        deadCodeInjection: false,
        selfDefending: false,
        debugProtection: false,
        disableConsoleOutput: false,
        numbersToExpressions: false,
        simplify: true,
        transformObjectKeys: false,
        unicodeEscapeSequence: false,
        seed: 3000,                 // same build in, same output out
      });
      return { code: out.getObfuscatedCode(), map: null };
    },
    // Fails the build if any creature sign is still readable in a shipped file.
    generateBundle(_options, bundle) {
      const texts = [...SIGNS, ...Object.values(OWN_SIGNS).flat(), ...Object.keys(SIGN_WEIGHT)];
      for (const file of Object.values(bundle)) {
        const body = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '';
        for (const t of texts) if (body.includes(t)) this.error(`sign text "${t}" is readable in ${file.fileName}`);
      }
    },
  };
}
