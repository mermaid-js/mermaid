/**
 * #369 (gitGraph T4a, D267): the `git`, `gitInv` and `gitBranchLabel` palettes and the commit and
 * tag label variables of every built-in theme against v12 12.2.0's resolved
 * `getThemeVariables()` (D151: v12 is the oracle). The theme values match in every theme, and
 * under base-colour, `darkMode` and numbered overrides they follow v12's rule.
 */
import { THEME_NAMES, createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { gitGraph } from '@mermaid-js/diagram-gitgraph';
import { hex } from './hex.ts';
import { v12Table, varies, type V12Table } from './v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}',
    '{"primaryColor":"#3366cc"}',
    '{"darkMode":true}',
    '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}',
    '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}',
    '{"git1":"#123456"}',
    '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}',
    '{"tagBorder":"#112233"}',
    '{"tagLabelBorder":"#445566"}',
    '{"tagBorder":"#112233","tagLabelBorder":"#445566"}',
    '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}',
    '{"primaryBorderColor":"#123456"}',
    '{"cScale1":"#abcdef","cScale5":"#fedcba"}',
    '{"pie2":"#111111","pie5":"#222222"}',
  ],
  themes: {
    'redux-color': {
      git0: varies({
        none: 'hsl(240, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(240, 90%, 100%)',
      }),
      git1: varies({
        none: 'hsl(240, 22.2222222222%, 67.9411764706%)',
        '{"darkMode":true}': 'hsl(240, 22.2222222222%, 100%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(60, 90%, 75%)',
        '{"darkMode":true}': 'hsl(60, 90%, 100%)',
      }),
      git3: varies({
        none: 'hsl(210, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(210, 90%, 100%)',
      }),
      git4: varies({
        none: 'hsl(180, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(180, 90%, 100%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(150, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(150, 90%, 100%)',
      }),
      git6: varies({
        none: 'hsl(300, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(300, 90%, 100%)',
      }),
      git7: varies({
        none: 'hsl(0, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(0, 90%, 100%)',
      }),
      gitInv0: varies({
        none: 'rgb(140.1250000002, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv1: varies({
        none: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
        '{"darkMode":true}': '#000000',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: 'rgb(6.375, 6.375, 121.125)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv3: varies({
        none: 'rgb(140.1250000002, 73.7500000001, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv4: varies({
        none: 'rgb(140.1250000002, 7.375, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#ffffff',
      }),
      gitInv5: varies({
        none: 'rgb(140.1250000002, 7.375, 73.7500000001)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: 'rgb(7.375, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv7: varies({
        none: 'rgb(7.375, 140.1250000002, 140.1250000002)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitBranchLabel0: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: '#333333',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3399cc',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 51, 204)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(-120, 0%, 80%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 50%)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#cccccc',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(247.5, 0%, 9.2156862745%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    redux: {
      git0: varies({
        none: 'hsl(240, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(240, 90%, 100%)',
      }),
      git1: varies({
        none: 'hsl(240, 22.2222222222%, 67.9411764706%)',
        '{"darkMode":true}': 'hsl(240, 22.2222222222%, 100%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(60, 90%, 75%)',
        '{"darkMode":true}': 'hsl(60, 90%, 100%)',
      }),
      git3: varies({
        none: 'hsl(210, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(210, 90%, 100%)',
      }),
      git4: varies({
        none: 'hsl(180, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(180, 90%, 100%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(150, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(150, 90%, 100%)',
      }),
      git6: varies({
        none: 'hsl(300, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(300, 90%, 100%)',
      }),
      git7: varies({
        none: 'hsl(0, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(0, 90%, 100%)',
      }),
      gitInv0: varies({
        none: 'rgb(140.1250000002, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv1: varies({
        none: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
        '{"darkMode":true}': '#000000',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: 'rgb(6.375, 6.375, 121.125)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv3: varies({
        none: 'rgb(140.1250000002, 73.7500000001, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv4: varies({
        none: 'rgb(140.1250000002, 7.375, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#ffffff',
      }),
      gitInv5: varies({
        none: 'rgb(140.1250000002, 7.375, 73.7500000001)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: 'rgb(7.375, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv7: varies({
        none: 'rgb(7.375, 140.1250000002, 140.1250000002)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitBranchLabel0: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#28253D',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: '#333333',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3399cc',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 51, 204)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(-120, 0%, 80%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 50%)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#cccccc',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(247.5, 0%, 9.2156862745%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    'redux-dark': {
      git0: varies({
        none: 'hsl(180, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 37.3529411765%)',
      }),
      git1: varies({
        none: 'hsl(180, 1.5873015873%, 3.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 53.3529411765%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(20, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
        '{"darkMode":true}': 'hsl(20, 1.5873015873%, 37.3529411765%)',
      }),
      git3: varies({
        none: 'hsl(150, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
        '{"darkMode":true}': 'hsl(150, 1.5873015873%, 37.3529411765%)',
      }),
      git4: varies({
        none: 'hsl(120, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
        '{"darkMode":true}': 'hsl(120, 1.5873015873%, 37.3529411765%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(90, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
        '{"darkMode":true}': 'hsl(90, 1.5873015873%, 37.3529411765%)',
      }),
      git6: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"darkMode":true}': 'hsl(240, 1.5873015873%, 37.3529411765%)',
      }),
      git7: varies({
        none: 'hsl(300, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
        '{"darkMode":true}': 'hsl(300, 1.5873015873%, 37.3529411765%)',
      }),
      gitInv0: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 158.238095238)',
      }),
      gitInv1: varies({
        none: 'rgb(246.5857142856, 246.3142857142, 246.3142857142)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"darkMode":true}': 'rgb(120.838095238, 117.0619047618, 117.0619047618)',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
        '{"darkMode":true}': 'rgb(158.238095238, 160.2539682539, 161.2619047618)',
      }),
      gitInv3: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 159.7499999999)',
      }),
      gitInv4: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 161.2619047618)',
      }),
      gitInv5: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
        '{"darkMode":true}': 'rgb(159.7499999999, 158.238095238, 161.2619047618)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 161.2619047618, 158.238095238)',
      }),
      gitInv7: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
        '{"darkMode":true}': 'rgb(158.238095238, 161.2619047618, 158.238095238)',
      }),
      gitBranchLabel0: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(180, 1.5873015873%, 28.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#e0dfdf',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#1f2020',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: '#cccccc',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    'redux-dark-color': {
      git0: varies({
        none: 'hsl(180, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 37.3529411765%)',
      }),
      git1: varies({
        none: 'hsl(180, 1.5873015873%, 3.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"darkMode":true}': 'hsl(180, 1.5873015873%, 53.3529411765%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(20, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
        '{"darkMode":true}': 'hsl(20, 1.5873015873%, 37.3529411765%)',
      }),
      git3: varies({
        none: 'hsl(150, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
        '{"darkMode":true}': 'hsl(150, 1.5873015873%, 37.3529411765%)',
      }),
      git4: varies({
        none: 'hsl(120, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
        '{"darkMode":true}': 'hsl(120, 1.5873015873%, 37.3529411765%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(90, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
        '{"darkMode":true}': 'hsl(90, 1.5873015873%, 37.3529411765%)',
      }),
      git6: varies({
        none: 'hsl(240, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"darkMode":true}': 'hsl(240, 1.5873015873%, 37.3529411765%)',
      }),
      git7: varies({
        none: 'hsl(300, 1.5873015873%, 0%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
        '{"darkMode":true}': 'hsl(300, 1.5873015873%, 37.3529411765%)',
      }),
      gitInv0: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 158.238095238)',
      }),
      gitInv1: varies({
        none: 'rgb(246.5857142856, 246.3142857142, 246.3142857142)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"darkMode":true}': 'rgb(120.838095238, 117.0619047618, 117.0619047618)',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
        '{"darkMode":true}': 'rgb(158.238095238, 160.2539682539, 161.2619047618)',
      }),
      gitInv3: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 159.7499999999)',
      }),
      gitInv4: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
        '{"darkMode":true}': 'rgb(161.2619047618, 158.238095238, 161.2619047618)',
      }),
      gitInv5: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
        '{"darkMode":true}': 'rgb(159.7499999999, 158.238095238, 161.2619047618)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
        '{"darkMode":true}': 'rgb(161.2619047618, 161.2619047618, 158.238095238)',
      }),
      gitInv7: varies({
        none: '#ffffff',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
        '{"darkMode":true}': 'rgb(158.238095238, 161.2619047618, 158.238095238)',
      }),
      gitBranchLabel0: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(180, 1.5873015873%, 28.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#e0dfdf',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#1f2020',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: '#cccccc',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    default: {
      git0: varies({
        none: 'hsl(240, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(240, 100%, 96.2745098039%)',
      }),
      git1: varies({
        none: 'hsl(60, 100%, 43.5294117647%)',
        '{"darkMode":true}': 'hsl(60, 100%, 93.5294117647%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(80, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(80, 100%, 96.2745098039%)',
      }),
      git3: varies({
        none: 'hsl(210, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(210, 100%, 96.2745098039%)',
      }),
      git4: varies({
        none: 'hsl(180, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(180, 100%, 96.2745098039%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(150, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(150, 100%, 96.2745098039%)',
      }),
      git6: varies({
        none: 'hsl(300, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(300, 100%, 96.2745098039%)',
      }),
      git7: varies({
        none: 'hsl(0, 100%, 46.2745098039%)',
        '{"darkMode":true}': 'hsl(0, 100%, 96.2745098039%)',
      }),
      gitInv0: 'hsl(60, 100%, 3.7254901961%)',
      gitInv1: 'rgb(0, 0, 160.5)',
      gitInv2: 'rgb(48.8333333334, 0, 146.5000000001)',
      gitInv3: 'rgb(146.5000000001, 73.2500000001, 0)',
      gitInv4: 'rgb(146.5000000001, 0, 0)',
      gitInv5: varies({
        none: 'rgb(146.5000000001, 0, 73.2500000001)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: 'rgb(0, 146.5000000001, 0)',
      gitInv7: 'rgb(0, 146.5000000001, 146.5000000001)',
      gitBranchLabel0: '#ffffff',
      gitBranchLabel1: 'black',
      gitBranchLabel2: 'black',
      gitBranchLabel3: '#ffffff',
      gitBranchLabel4: 'black',
      gitBranchLabel5: 'black',
      gitBranchLabel6: varies({
        none: 'black',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: 'black',
      commitLabelColor: varies({
        none: '#000021',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
      }),
      commitLabelBackground: varies({
        none: '#ffffde',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#131300',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
      }),
      tagLabelBackground: varies({
        none: '#ECECFF',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(240, 60%, 86.2745098039%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    dark: {
      git0: varies({
        none: 'hsl(180, 1.5873015873%, 48.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 70%)',
      }),
      git1: varies({
        none: 'hsl(321.6393442623, 65.5913978495%, 38.2352941176%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: 'hsl(194.4, 16.5562913907%, 49.6078431373%)',
      git3: 'hsl(23.0769230769, 49.0566037736%, 40.7843137255%)',
      git4: varies({
        none: 'hsl(0, 83.3333333333%, 43.5294117647%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': 'hsl(30, 97.1428571429%, 100%)',
      }),
      git5: 'hsl(289.1666666667, 100%, 24.1176470588%)',
      git6: 'hsl(35.1315789474, 98.7012987013%, 40.1960784314%)',
      git7: 'hsl(106.1538461538, 84.4155844156%, 35.0980392157%)',
      gitInv0: varies({
        none: 'rgb(133.6571428571, 129.7428571428, 129.7428571428)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(30.6, 91.8, 122.4)',
      }),
      gitInv1: 'rgb(93.5483870969, 221.4516129033, 139.677419355)',
      gitInv2: 'rgb(149.4437086091, 117.6092715231, 107.5562913906)',
      gitInv3: 'rgb(99.9811320754, 162.7735849057, 202.0188679245)',
      gitInv4: varies({
        none: 'rgb(51.5000000001, 236.5, 236.5)',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': '#000000',
      }),
      gitInv5: varies({
        none: 'rgb(154.2083333334, 255, 132.0000000001)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: 'rgb(51.331168831, 135.1948051946, 253.6688311688)',
      gitInv7: 'rgb(206.1818181817, 89.948051948, 241.051948052)',
      gitBranchLabel0: '#2c2c2c',
      gitBranchLabel1: 'lightgrey',
      gitBranchLabel2: 'lightgrey',
      gitBranchLabel3: '#2c2c2c',
      gitBranchLabel4: 'lightgrey',
      gitBranchLabel5: 'lightgrey',
      gitBranchLabel6: varies({
        none: 'lightgrey',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: 'lightgrey',
      commitLabelColor: varies({
        none: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(180, 1.5873015873%, 28.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#e0dfdf',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#1f2020',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: '#cccccc',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    forest: {
      git0: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"darkMode":true}': 'hsl(78.1578947368, 58.4615384615%, 99.5098039216%)',
      }),
      git1: varies({
        none: 'hsl(98.961038961, 100%, 59.9019607843%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"darkMode":true}': 'hsl(98.961038961, 100%, 100%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 59.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
        '{"darkMode":true}': 'hsl(78.1578947368, 58.4615384615%, 100%)',
      }),
      git3: varies({
        none: 'hsl(48.1578947368, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
        '{"darkMode":true}': 'hsl(48.1578947368, 58.4615384615%, 99.5098039216%)',
      }),
      git4: varies({
        none: 'hsl(18.1578947368, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
        '{"darkMode":true}': 'hsl(18.1578947368, 58.4615384615%, 99.5098039216%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(-11.8421052632, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
        '{"darkMode":true}': 'hsl(-11.8421052632, 58.4615384615%, 99.5098039216%)',
      }),
      git6: varies({
        none: 'hsl(138.1578947368, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"darkMode":true}': 'hsl(138.1578947368, 58.4615384615%, 99.5098039216%)',
      }),
      git7: varies({
        none: 'hsl(198.1578947368, 58.4615384615%, 49.5098039216%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
        '{"darkMode":true}': 'hsl(198.1578947368, 58.4615384615%, 99.5098039216%)',
      }),
      gitInv0: varies({
        none: 'rgb(99.6153846152, 54.9423076922, 202.5576923076)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"darkMode":true}': 'rgb(0.9615384615, 0.5192307692, 1.9807692306)',
      }),
      gitInv1: varies({
        none: 'rgb(132.7922077921, 0, 204.5000000001)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"darkMode":true}': '#000000',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: 'rgb(79.4230769229, 42.8884615385, 163.6115384614)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
        '{"darkMode":true}': '#000000',
      }),
      gitInv3: varies({
        none: 'rgb(54.9423076922, 84.0769230769, 202.5576923076)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
        '{"darkMode":true}': 'rgb(0.5192307692, 0.8076923076, 1.9807692306)',
      }),
      gitInv4: varies({
        none: 'rgb(54.9423076922, 157.8846153846, 202.5576923076)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
        '{"darkMode":true}': 'rgb(0.5192307692, 1.5384615384, 1.9807692306)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#ffffff',
      }),
      gitInv5: varies({
        none: 'rgb(54.9423076922, 202.5576923076, 173.4230769229)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
        '{"darkMode":true}': 'rgb(0.5192307692, 1.9807692306, 1.6923076922)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: 'rgb(202.5576923076, 54.9423076922, 157.8846153846)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
        '{"darkMode":true}': 'rgb(1.9807692306, 0.5192307692, 1.5384615384)',
      }),
      gitInv7: varies({
        none: 'rgb(202.5576923076, 99.6153846152, 54.9423076922)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
        '{"darkMode":true}': 'rgb(1.9807692306, 0.9615384615, 0.5192307692)',
      }),
      gitBranchLabel0: varies({
        none: '#ffffff',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#cc9933',
      }),
      gitBranchLabel1: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#ffffff',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#cc9933',
      }),
      gitBranchLabel4: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: '#32004d',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: '#cdffb2',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#321b67',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#cde498',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(78.1578947368, 18.4615384615%, 64.5098039216%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    neutral: {
      git0: varies({
        none: 'hsl(0, 0%, 70.6862745098%)',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': 'hsl(210, 68%, 55.3921568627%)',
      }),
      git1: varies({
        none: '#555',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: '#BBB',
      git3: '#777',
      git4: varies({
        none: '#999',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': '#fedcba',
      }),
      git5: '#DDD',
      git6: '#FFF',
      git7: '#DDD',
      gitInv0: varies({
        none: 'rgb(74.75, 74.75, 74.75)',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': 'rgb(191.1000000002, 113.7500000001, 36.4)',
      }),
      gitInv1: '#aaaaaa',
      gitInv2: '#444444',
      gitInv3: '#888888',
      gitInv4: varies({
        none: '#666666',
        '{"cScale1":"#abcdef","cScale5":"#fedcba"}': '#012345',
      }),
      gitInv5: varies({
        none: '#222222',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: '#000000',
      gitInv7: '#222222',
      gitBranchLabel0: '#333',
      gitBranchLabel1: 'white',
      gitBranchLabel2: '#333',
      gitBranchLabel3: 'white',
      gitBranchLabel4: '#333',
      gitBranchLabel5: '#333',
      gitBranchLabel6: varies({
        none: '#333',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: '#333',
      commitLabelColor: varies({
        none: 'rgb(2.7499999999, 2.7499999999, 2.7499999999)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(0, 0%, 98.9215686275%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#111111',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#eee',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(0, 0%, 83.3333333333%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    base: {
      git0: varies({
        none: 'hsl(40.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 60%, 25%)',
        '{"darkMode":true}': 'hsl(40.5882352941, 100%, 100%)',
      }),
      git1: varies({
        none: 'hsl(-79.4117647059, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(20, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 25%)',
        '{"darkMode":true}': 'hsl(-79.4117647059, 100%, 100%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(220.5882352941, 100%, 73.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(100, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(40, 60%, 30%)',
        '{"darkMode":true}': 'hsl(220.5882352941, 100%, 100%)',
      }),
      git3: varies({
        none: 'hsl(10.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(190, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(190, 60%, 25%)',
        '{"darkMode":true}': 'hsl(10.5882352941, 100%, 100%)',
      }),
      git4: varies({
        none: 'hsl(-19.4117647059, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(160, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(160, 60%, 25%)',
        '{"darkMode":true}': 'hsl(-19.4117647059, 100%, 100%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(-49.4117647059, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(130, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(130, 60%, 25%)',
        '{"darkMode":true}': 'hsl(-49.4117647059, 100%, 100%)',
      }),
      git6: varies({
        none: 'hsl(100.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(280, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(280, 60%, 25%)',
        '{"darkMode":true}': 'hsl(100.5882352941, 100%, 100%)',
      }),
      git7: varies({
        none: 'hsl(160.5882352941, 100%, 68.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(340, 60%, 25%)',
        '{"primaryColor":"#3366cc"}': 'hsl(340, 60%, 25%)',
        '{"darkMode":true}': 'hsl(160.5882352941, 100%, 100%)',
      }),
      gitInv0: varies({
        none: 'rgb(0, 52.2500000001, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 204, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 204, 153)',
        '{"darkMode":true}': '#000000',
      }),
      gitInv1: varies({
        none: 'rgb(52.2500000001, 161.5000000002, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 204, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(204, 153, 229.5)',
        '{"darkMode":true}': '#000000',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: 'rgb(136.0000000002, 92.0000000001, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(204, 153, 229.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(132.6, 163.2, 224.4)',
        '{"darkMode":true}': '#000000',
      }),
      gitInv3: varies({
        none: 'rgb(0, 133.0000000002, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 165.75, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 165.75, 153)',
        '{"darkMode":true}': '#000000',
      }),
      gitInv4: varies({
        none: 'rgb(0, 161.5000000002, 109.2500000001)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 178.5)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 178.5)',
        '{"darkMode":true}': '#000000',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#ffffff',
      }),
      gitInv5: varies({
        none: 'rgb(0, 161.5000000002, 28.5)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(229.5, 153, 216.75)',
        '{"primaryColor":"#3366cc"}': 'rgb(229.5, 153, 216.75)',
        '{"darkMode":true}': '#000000',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: 'rgb(109.2500000001, 0, 161.5000000002)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(178.5, 229.5, 153)',
        '{"primaryColor":"#3366cc"}': 'rgb(178.5, 229.5, 153)',
        '{"darkMode":true}': '#000000',
      }),
      gitInv7: varies({
        none: 'rgb(161.5000000002, 0, 52.2500000001)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'rgb(153, 229.5, 204)',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 229.5, 204)',
        '{"darkMode":true}': '#000000',
      }),
      gitBranchLabel0: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: 'rgb(11.0000000001, 34.0000000002, 0)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3399cc',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 51, 204)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(-79.4117647059, 100%, 93.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 50%)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#fff4dd',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(40.5882352941, 60%, 83.3333333333%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          'hsl(220, 20%, 40%)',
        '{"primaryColor":"#3366cc"}': 'hsl(220, 20%, 40%)',
        '{"darkMode":true}': 'hsl(40.5882352941, 60%, 100%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    neo: {
      git0: varies({
        none: 'hsl(240, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(240, 90%, 100%)',
      }),
      git1: varies({
        none: 'hsl(240, 22.2222222222%, 67.9411764706%)',
        '{"darkMode":true}': 'hsl(240, 22.2222222222%, 100%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: varies({
        none: 'hsl(60, 90%, 75%)',
        '{"darkMode":true}': 'hsl(60, 90%, 100%)',
      }),
      git3: varies({
        none: 'hsl(210, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(210, 90%, 100%)',
      }),
      git4: varies({
        none: 'hsl(180, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(180, 90%, 100%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: varies({
        none: 'hsl(150, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(150, 90%, 100%)',
      }),
      git6: varies({
        none: 'hsl(300, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(300, 90%, 100%)',
      }),
      git7: varies({
        none: 'hsl(0, 90%, 71.0784313725%)',
        '{"darkMode":true}': 'hsl(0, 90%, 100%)',
      }),
      gitInv0: varies({
        none: 'rgb(140.1250000002, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv1: varies({
        none: 'rgb(99.9166666666, 99.9166666666, 63.5833333333)',
        '{"darkMode":true}': '#000000',
        '{"git1":"#123456"}': '#ffffff',
      }),
      gitInv2: varies({
        none: 'rgb(6.375, 6.375, 121.125)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv3: varies({
        none: 'rgb(140.1250000002, 73.7500000001, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv4: varies({
        none: 'rgb(140.1250000002, 7.375, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#ffffff',
      }),
      gitInv5: varies({
        none: 'rgb(140.1250000002, 7.375, 73.7500000001)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: varies({
        none: 'rgb(7.375, 140.1250000002, 7.375)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitInv7: varies({
        none: 'rgb(7.375, 140.1250000002, 140.1250000002)',
        '{"darkMode":true}': 'rgb(0, 0, 0)',
      }),
      gitBranchLabel0: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#333',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: '#333333',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3399cc',
        '{"primaryColor":"#3366cc"}': 'rgb(153, 51, 204)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(-120, 0%, 80%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"primaryColor":"#3366cc"}': 'hsl(100, 60%, 50%)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#cccccc',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: 'hsl(0, 0%, 70%)',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
    'neo-dark': {
      git0: 'hsl(0, 100%, 27.1568627451%)',
      git1: varies({
        none: 'hsl(321.6393442623, 65.5913978495%, 43.2352941176%)',
        '{"git1":"#123456"}': '#123456',
      }),
      git2: 'hsl(194.4, 16.5562913907%, 54.6078431373%)',
      git3: 'hsl(23.0769230769, 49.0566037736%, 45.7843137255%)',
      git4: varies({
        none: 'hsl(0, 83.3333333333%, 48.5294117647%)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#123456',
      }),
      git5: 'hsl(289.1666666667, 100%, 39.1176470588%)',
      git6: 'hsl(35.1315789474, 98.7012987013%, 55.1960784314%)',
      git7: 'hsl(106.1538461538, 84.4155844156%, 40.0980392157%)',
      gitInv0: 'rgb(116.5, 255, 255)',
      gitInv1: varies({
        none: 'rgb(72.4354838711, 217.0645161291, 124.5967741937)',
        '{"git1":"#123456"}': 'rgb(214.9326923077, 139.2500000001, 63.5673076925)',
      }),
      gitInv2: 'rgb(134.9139072846, 105.7847682118, 96.5860927152)',
      gitInv3: 'rgb(80.9764150943, 151.4669811321, 195.5235849057)',
      gitInv4: varies({
        none: 'rgb(28.1250000001, 234.375, 234.375)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}':
          'rgb(214.9326923077, 139.2500000001, 63.5673076925)',
      }),
      gitInv5: varies({
        none: 'rgb(91.5208333333, 255, 55.5000000001)',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#654321',
      }),
      gitInv6: 'rgb(1.4837662338, 94.9610389609, 227.0162337661)',
      gitInv7: 'rgb(199.2272727271, 66.435064935, 239.0649350649)',
      gitBranchLabel0: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel1: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel2: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel3: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel4: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel5: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      gitBranchLabel6: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
        '{"git4":"#123456","gitInv5":"#654321","gitBranchLabel6":"#abcdef"}': '#abcdef',
      }),
      gitBranchLabel7: varies({
        none: '#e0dfdf',
        '{"darkMode":true}': 'black',
        '{"labelTextColor":"#3366cc","actorTextColor":"#3366cc"}': '#3366cc',
      }),
      commitLabelColor: varies({
        none: 'rgb(183.8476190475, 181.5523809523, 181.5523809523)',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#010203',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#abcdef',
      }),
      commitLabelBackground: varies({
        none: 'hsl(180, 1.5873015873%, 28.3529411765%)',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#cc6633',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#040506',
      }),
      tagLabelColor: varies({
        none: '#e0dfdf',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#070809',
        '{"background":"#123456","primaryTextColor":"#654321","secondaryTextColor":"#abcdef"}':
          '#654321',
      }),
      tagLabelBackground: varies({
        none: '#1f2020',
        '{"primaryColor":"#3366cc","secondaryColor":"#cc6633","tertiaryColor":"#66cc33"}':
          '#3366cc',
        '{"primaryColor":"#3366cc"}': '#3366cc',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '#0a0b0c',
      }),
      tagLabelBorder: varies({
        none: '#cccccc',
        '{"tagBorder":"#112233"}': '#112233',
        '{"tagLabelBorder":"#445566"}': '#445566',
        '{"tagBorder":"#112233","tagLabelBorder":"#445566"}': '#445566',
        '{"primaryBorderColor":"#123456"}': '#123456',
      }),
      commitLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '12px',
      }),
      tagLabelFontSize: varies({
        none: '10px',
        '{"commitLabelColor":"#010203","commitLabelBackground":"#040506","commitLabelFontSize":"12px","tagLabelColor":"#070809","tagLabelBackground":"#0a0b0c","tagLabelFontSize":"14px"}':
          '14px',
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const PALETTES = ['git', 'gitInv', 'gitBranchLabel'] as const;
type Palettes = Record<(typeof PALETTES)[number], string[]>;

function v12Palettes(theme: string, themeVariables: object = {}): Palettes {
  const vars = v12Vars(theme, themeVariables);
  const out = {} as Palettes;
  for (const p of PALETTES)
    out[p] = Array.from({ length: 8 }, (_, i) => hex(vars[`${p}${i}`], String));
  return out;
}

async function v13Theme(theme: ThemeName, themeVariables?: object) {
  return createTheme(await loadTheme(theme), {
    diagram: gitGraph.theme,
    cssVariables: false,
    themeVariables: themeVariables as Record<string, unknown>,
  });
}

async function v13Palettes(theme: ThemeName, themeVariables?: object): Promise<Palettes> {
  const t = await v13Theme(theme, themeVariables);
  const out = {} as Palettes;
  for (const p of PALETTES) out[p] = t.palette(p).map((c) => hex(c, String));
  return out;
}

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

describe('git, gitInv and gitBranchLabel against v12 12.2.0 (#369, D267)', () => {
  it.each(V12_THEMES)('%s: the theme values', async (theme) => {
    expect(await v13Palettes(theme)).toEqual(v12Palettes(theme));
  });

  it.each(V12_THEMES)('%s: under primaryColor, secondaryColor and tertiaryColor', async (theme) => {
    const vars = { primaryColor: '#3366cc', secondaryColor: '#cc6633', tertiaryColor: '#66cc33' };
    expect(await v13Palettes(theme, vars)).toEqual(v12Palettes(theme, vars));
  });

  it.each(V12_THEMES)('%s: under primaryColor alone', async (theme) => {
    const vars = { primaryColor: '#3366cc' };
    expect(await v13Palettes(theme, vars)).toEqual(v12Palettes(theme, vars));
  });

  it.each(V12_THEMES)('%s: under darkMode', async (theme) => {
    const vars = { darkMode: true };
    expect(await v13Palettes(theme, vars)).toEqual(v12Palettes(theme, vars));
  });

  // D334: v12's branch labels read sequence's `labelTextColor` (forest sets it from
  // `actorTextColor`); v13's read the shared label ink `scaleLabelColor`, which an author's
  // override moves where v12's label colour moved.
  it.each(V12_THEMES)(
    '%s: labels follow a scaleLabelColor override as v12 follows labelTextColor',
    async (theme) => {
      const ink = '#3366cc';
      expect((await v13Palettes(theme, { scaleLabelColor: ink })).gitBranchLabel).toEqual(
        v12Palettes(theme, { labelTextColor: ink, actorTextColor: ink }).gitBranchLabel
      );
    }
  );

  it.each(V12_THEMES)('%s: a numbered override replaces its slot verbatim', async (theme) => {
    const vars = { git4: '#123456', gitInv5: '#654321', gitBranchLabel6: '#abcdef' };
    const now = await v13Palettes(theme, vars);
    expect([now.git[4], now.gitInv[5], now.gitBranchLabel[6]]).toEqual([
      '#123456',
      '#654321',
      '#abcdef',
    ]);
    expect(now).toEqual(v12Palettes(theme, vars));
  });

  it.each(V12_THEMES)('%s: gitInv follows a git override where v12 does', async (theme) => {
    const vars = { git1: '#123456' };
    expect(await v13Palettes(theme, vars)).toEqual(v12Palettes(theme, vars));
  });
});

const LABEL_COLOURS = [
  'commitLabelColor',
  'commitLabelBackground',
  'tagLabelColor',
  'tagLabelBackground',
  'tagLabelBorder',
] as const;
const LABEL_SIZES = ['commitLabelFontSize', 'tagLabelFontSize'] as const;

async function v13Labels(theme: ThemeName, themeVariables?: object) {
  const t = await v13Theme(theme, themeVariables);
  return {
    ...Object.fromEntries(LABEL_COLOURS.map((n) => [n, hex(t.value(n), String)])),
    ...Object.fromEntries(LABEL_SIZES.map((n) => [n, t.number(n)])),
  };
}

function v12Labels(theme: string, themeVariables: object = {}) {
  const vars = v12Vars(theme, themeVariables);
  return {
    ...Object.fromEntries(LABEL_COLOURS.map((n) => [n, hex(vars[n], String)])),
    ...Object.fromEntries(LABEL_SIZES.map((n) => [n, Number.parseFloat(String(vars[n]))])),
  };
}

/** The label variables that differ from v12's, by theme. */
async function differences(theme: ThemeName, vars?: object): Promise<string[]> {
  const now = await v13Labels(theme, vars);
  const old = v12Labels(theme, vars);
  return Object.keys(old).filter((k) => now[k as keyof typeof now] !== old[k as keyof typeof old]);
}

/**
 * The differences left (GAPS.md "#369 T4a"). v12 derives `primaryBorderColor` with a khroma
 * saturation step (`mkBorder`), which the DSL has no function for; the built-in themes pin v12's
 * resolved border, but `base` takes only the shared rules (R-THEME-5), whose `primaryBorderColor`
 * approximates it, so its `tagLabelBorder` is off by default and under every base-colour override.
 * Under `darkMode` v12 also turns the unset text colour of `base`, `neo`, `redux` and
 * `redux-color` to `#eee`, which `tagLabelColor` follows (as for `cScaleLabel`, #338).
 */
const LEFT: Readonly<Record<string, Partial<Record<ThemeName, readonly string[]>>>> = {
  values: { base: ['tagLabelBorder'] },
  darkMode: {
    base: ['tagLabelColor', 'tagLabelBorder'],
    neo: ['tagLabelColor'],
    redux: ['tagLabelColor'],
    'redux-color': ['tagLabelColor'],
  },
};

describe('commit and tag label variables against v12 12.2.0 (#369, D267)', () => {
  it.each(V12_THEMES)('%s: the theme values', async (theme) => {
    expect(await differences(theme)).toEqual(LEFT.values?.[theme] ?? []);
    const now = await v13Labels(theme);
    expect(now.commitLabelFontSize).toBe(10);
    expect(now.tagLabelFontSize).toBe(10);
  });

  it.each(V12_THEMES)('%s: an author value wins, tagBorder included', async (theme) => {
    const vars = {
      commitLabelColor: '#010203',
      commitLabelBackground: '#040506',
      commitLabelFontSize: '12px',
      tagLabelColor: '#070809',
      tagLabelBackground: '#0a0b0c',
      tagLabelFontSize: '14px',
    };
    expect(await differences(theme, vars)).toEqual(LEFT.values?.[theme] ?? []);
    for (const border of [
      { tagBorder: '#112233' },
      { tagLabelBorder: '#445566' },
      { tagBorder: '#112233', tagLabelBorder: '#445566' },
    ])
      expect((await v13Labels(theme, border)).tagLabelBorder, JSON.stringify(border)).toBe(
        v12Labels(theme, border).tagLabelBorder
      );
  });

  const OVERRIDES: Readonly<Record<string, object>> = {
    base: { primaryColor: '#3366cc', secondaryColor: '#cc6633', tertiaryColor: '#66cc33' },
    primary: { primaryColor: '#3366cc' },
    darkMode: { darkMode: true },
    text: { background: '#123456', primaryTextColor: '#654321', secondaryTextColor: '#abcdef' },
    border: { primaryBorderColor: '#123456' },
  };

  it.each(V12_THEMES)('%s: follows the base colours as v12 does', async (theme) => {
    for (const [name, vars] of Object.entries(OVERRIDES)) {
      const left = LEFT[name]?.[theme] ?? (name === 'border' ? [] : (LEFT.values?.[theme] ?? []));
      expect(await differences(theme, vars), name).toEqual(left);
    }
  });
});

// D334: in neutral (and v12 dark, replaced in D907) the git palette reads `cScale<n>` (v12 read
// `pie<n+1>`, which v12 derives from `cScale`): an author's `cScale<n>` moves it, as in v12, and
// an author's `pie<n>` does not (v12 ignores it there too).
describe('neutral git follows cScale, not pie (D334, D907)', () => {
  it.each(['neutral'] as const)('%s', async (theme) => {
    for (const vars of [
      { cScale1: '#abcdef', cScale5: '#fedcba' },
      { pie2: '#111111', pie5: '#222222' },
    ])
      expect((await v13Palettes(theme, vars)).git, JSON.stringify(vars)).toEqual(
        v12Palettes(theme, vars).git
      );
  });
});
