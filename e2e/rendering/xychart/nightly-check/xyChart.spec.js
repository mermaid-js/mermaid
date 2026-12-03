import { test, expect } from '@playwright/test';
import { imgSnapshotTest } from '../../../helpers/util.ts';

const assertBarLabelsWithinBars = async (page, orientation = 'vertical') => {
  await page.locator('g.bar-plot-0').evaluate((plot, barOrientation) => {
    const vertical = barOrientation === 'vertical';

    // Bars are bound to every data point, but a value below the axis floor
    // renders as a degenerate (zero/negative extent) rect with NO label. Keep
    // only real bars so the label↔bar pairing isn't thrown off by them — pairing
    // by index against the unfiltered rect list silently mismatches every label
    // after the first dropped bar.
    const bars = [...plot.querySelectorAll('rect')]
      .map((rect) => ({
        x: parseFloat(rect.getAttribute('x') ?? '0'),
        y: parseFloat(rect.getAttribute('y') ?? '0'),
        width: parseFloat(rect.getAttribute('width') ?? '0'),
        height: parseFloat(rect.getAttribute('height') ?? '0'),
      }))
      .filter((bar) => bar.width > 0 && bar.height > 0);

    const labels = [...plot.querySelectorAll('text')].map((text) => {
      const box = text.getBBox();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });

    // A label-less chart would make every check below vacuous, so fail loudly.
    if (labels.length === 0) {
      throw new Error('xychart: showDataLabel is on but no data labels were rendered');
    }

    const center = (box, axis) => (axis === 'x' ? box.x + box.width / 2 : box.y + box.height / 2);
    const shortAxis = vertical ? 'x' : 'y';

    for (const label of labels) {
      // Each label is centered on the short axis of its own bar, so pair it with
      // the nearest bar along that axis (robust to filtered/degenerate bars).
      let bar;
      let best = Infinity;
      for (const candidate of bars) {
        const distance = Math.abs(center(candidate, shortAxis) - center(label, shortAxis));
        if (distance < best) {
          best = distance;
          bar = candidate;
        }
      }
      if (!bar) {
        throw new Error('xychart: a data label has no matching bar');
      }

      // Centered on the short axis, and contained along the long axis.
      if (best > 5) {
        throw new Error('xychart: data label not centered on its bar');
      }
      if (vertical) {
        // Allow 1px tolerance: getBBox() height can be 1.2-1.45x the nominal font size,
        // so the rendered text may marginally overflow the bar edge by a fraction of a pixel.
        if (label.y <= bar.y - 1) {
          throw new Error('xychart: label top above bar');
        }
        if (label.y + label.height >= bar.y + bar.height + 1) {
          throw new Error('xychart: label bottom below bar');
        }
      } else {
        if (label.x <= bar.x) {
          throw new Error('xychart: label left of bar');
        }
        if (label.x + label.width >= bar.x + bar.width) {
          throw new Error('xychart: label right of bar');
        }
      }
    }
  }, orientation);
};

const assertAxisLabelRotation = async (page, expectedRotation) => {
  const transforms = await page
    .locator('g.bottom-axis > g.label > text')
    .evaluateAll((texts) => texts.map((text) => text.getAttribute('transform')));
  for (const transform of transforms) {
    expect(transform).toContain(`rotate(${expectedRotation})`);
  }
};

test.describe('XY Chart', () => {
  test('should render legends for named plots', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart-beta
        title "An Example Chart"
        x-axis ["90d", "60d", "30d", "7d", "1d", "Current"]
        y-axis "Seconds" 0 --> 198.2
        line "avg" [48.1, 41.5, 45.7, 72.8, 67.7, 59.9]
        line "p50" [38.2, 36.8, 39.7, 54.5, 49.0, 38.4]
        bar "p95" [112.2, 75.3, 103.0, 177.0, 180.2, 109.4]
      `,
      {}
    );

    await expect(page.locator('g.legend text')).toHaveCount(3);
    await expect(page.locator('g.legend')).toContainText('avg');
    await expect(page.locator('g.legend')).toContainText('p50');
    await expect(page.locator('g.legend')).toContainText('p95');
    await expect(page.locator('g.legend path')).toHaveCount(2);
    await expect(page.locator('g.legend rect')).toHaveCount(1);
  });

  test('should use the correct distances between data points', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        x-axis 0 --> 2
        line [0, 1, 0, 1]
        bar [1, 0, 1, 0]
      `,
      {}
    );
    await expect(page.locator('svg')).toBeVisible();
  });

  test('should render data labels within each bar in the vertical xy-chart', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        showDataLabel: true
    ---
    xychart
            title "Sales Revenue"
            x-axis Months [jan,b,c]
            y-axis "Revenue (in $)" 4000 --> 12000
            bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000, 3000, 2000, 500, 2000, 3000, 11000, 5000, 6000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'vertical');
  });

  test('should render data labels within each bar in the horizontal xy-chart', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        showDataLabel: true
        chartOrientation: horizontal
    ---
    xychart
            title "Sales Revenue"
            x-axis Months [jan,b,c]
            y-axis "Revenue (in $)" 4000 --> 12000
            bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000, 3000, 2000, 500, 2000, 3000, 11000, 5000, 6000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'horizontal');
  });

  test('should render data labels within each bar in the vertical xy-chart with a lot of bars of different sizes', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      ---
      config:
        xyChart:
          showDataLabel: true
      ---
      xychart
        title "Sales Revenue"
        x-axis Months [jan,a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s]
        y-axis "Revenue (in $)" 4000 --> 12000
        bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000, 8000, 10000, 5000, 7600, 4999,11000 ,5000,6000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'vertical');
  });

  test('should render data labels within each bar in the horizontal xy-chart with a lot of bars of different sizes', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        showDataLabel: true
        chartOrientation: horizontal
    ---
    xychart
      title "Sales Revenue"
      x-axis Months [jan,a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s]
      y-axis "Revenue (in $)" 4000 --> 12000
      bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000, 8000, 10000, 5000, 7600, 4999,11000 ,5000,6000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'horizontal');
  });

  test('should render data labels correctly for a bar in the vertical xy-chart', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        showDataLabel: true
    ---
    xychart
            title "Sales Revenue"
            x-axis Months [jan]
            y-axis "Revenue (in $)" 3000 --> 12000
            bar [4000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'vertical');
  });

  test('should render data labels correctly for a bar in the horizontal xy-chart', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        showDataLabel: true
        chartOrientation: horizontal
    ---
    xychart
            title "Sales Revenue"
            x-axis Months [jan]
            y-axis "Revenue (in $)" 3000 --> 12000
            bar [4000]
    `,
      {}
    );

    await assertBarLabelsWithinBars(page, 'horizontal');
  });

  test('should render xy-chart with rotated label on x-axis', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        xAxis:
          showLabel: true
          labelRotation: 45
    ---
    xychart
      title "Git Commits per Month"
      x-axis "Date" [ 2023-04, 2023-05, 2023-06, 2023-07, 2023-08, 2023-09, 2023-10, 2023-11, 2023-12, 2024-01, 2024-02, 2024-03, 2024-04, 2024-05, 2024-06, 2024-07, 2024-08, 2024-09, 2024-10 ]
      y-axis "Number of Commits"
      bar    [ 344, 523, 81, 7, 3, 3, 5, 17, 5, 2, 7, 6, 4, 2, 9, 31, 79, 70, 50 ]
    `,
      {}
    );

    await assertAxisLabelRotation(page, '45');
  });

  test('should render xy-chart with normal rotation on x-axis when labelRotation value is greater than limit', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        xAxis:
          showLabel: true
          labelRotation: 120
    ---
    xychart
      title "Items Sold"
      x-axis "Item" [ Monitor, Mouse, Keyboard ]
      y-axis "Number of Sales"
      bar    [ 51, 72, 36 ]
    `,
      {}
    );

    await assertAxisLabelRotation(page, '0');
  });

  test('should render xy-chart with normal rotation on x-axis when labelRotation value is less than limit', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
    ---
    config:
      xyChart:
        xAxis:
          showLabel: true
          labelRotation: -100
    ---
    xychart
      title "Items Sold"
      x-axis "Item" [ Monitor, Mouse, Keyboard ]
      y-axis "Number of Sales"
      bar    [ 51, 72, 36 ]
    `,
      {}
    );

    await assertAxisLabelRotation(page, '0');
  });

  test('should centre the title over the plot area', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Revenue multiple by year"
        x-axis [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]
        y-axis "EV / NTM (x)" 0 --> 40
        bar [6, 5, 7, 12, 18, 35, 20, 10]
        line [5, 4, 6, 9, 15, 28, 18, 8]
      `,
      {}
    );

    const { titleCenter, plotCenter } = await page.locator('svg').evaluate((svg) => {
      const title = svg.querySelector('g.chart-title text').getBoundingClientRect();
      const axis = svg.querySelector('g.bottom-axis g.axis-line path').getBoundingClientRect();
      return {
        titleCenter: title.x + title.width / 2,
        plotCenter: axis.x + axis.width / 2,
      };
    });
    expect(Math.abs(titleCenter - plotCenter)).toBeLessThan(1);
  });

  test('x-axis range with same values is supported', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `---
title: Dirac delta function
---
xychart-beta
  x-axis "Only 0 matters" 0 --> 0
  line "dirac" [0, 0.5, 1]
`,
      {}
    );

    // Zero-width vertical line: Playwright's toBeVisible() treats a 0-bbox as hidden.
    await expect(page.locator('g.plot g.line-plot-0 path')).toHaveCount(1);
  });
  test('should keep legend text inside a wide chart scaled down to fit (#8283)', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Wide chart"
        x-axis "Elapsed Time" 0 --> 10
        y-axis "Percentage (%)" 0 --> 100
        line "CPU" [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
        line "RAM" [20, 30, 40, 50, 60, 70, 80, 90, 95, 90]
      `,
      { xyChart: { width: 4000 } }
    );

    // The 4000px wide SVG is scaled down to the viewport; text must still be measured
    // in SVG units so the legend labels keep their right padding inside the viewBox.
    // Guard the count first: Math.min() of no labels is Infinity and would pass.
    await expect(page.locator('g.legend text')).toHaveCount(2);
    const rightMargin = await page.locator('svg').evaluate((svg) => {
      const svgBox = svg.getBoundingClientRect();
      const scale = svgBox.width / svg.viewBox.baseVal.width;
      return Math.min(
        ...[...svg.querySelectorAll('g.legend text')].map(
          (text) => (svgBox.right - text.getBoundingClientRect().right) / scale
        )
      );
    });
    // legendPadding defaults to 10; allow some slack for font rendering differences.
    expect(rightMargin).toBeGreaterThan(5);
  });

  test('should drop the chart title when the chart is too short for it (#8283)', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Too short for a title"
        x-axis "Elapsed Time" 0 --> 10
        y-axis "Percentage (%)" 0 --> 100
        line "CPU" [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
      `,
      { xyChart: { width: 1200, height: 60 } }
    );

    await expect(page.locator('g.chart-title text')).toHaveCount(0);
    await expect(page.locator('g.plot g.line-plot-0 path')).toHaveCount(1);
  });

  test('should mark a break on a category axis and keep every category labelled', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Weekly visits"
        x-axis [W1, W2, W3, W4, //, W40, W41, W42]
        y-axis "Visits" 0 --> 200
        line [12, 18, 25 "launch", 31, 140, 152 "latest", 160]
      `,
      {}
    );

    await expect(page.locator('g.bottom-axis g.axis-break path')).toHaveCount(2);
    await expect(page.locator('g.bottom-axis g.axis-line path')).toHaveCount(2);
    await expect(page.locator('g.bottom-axis g.label text')).toHaveText([
      'W1',
      'W2',
      'W3',
      'W4',
      'W40',
      'W41',
      'W42',
    ]);
    await expect(page.locator('g.left-axis g.axis-break')).toHaveCount(0);

    const xs = await page
      .locator('g.bottom-axis g.label text')
      .evaluateAll((labels) => labels.map((label) => label.getBoundingClientRect().x));
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    const regular = steps[0];
    expect(steps[3]).toBeGreaterThan(regular * 1.9);
    expect(steps[3]).toBeLessThan(regular * 2.1);
  });

  test('should mark a break on a numeric axis and split the axis line', async ({
    page,
  }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Request latency"
        x-axis [p50, p90, p99, p999]
        y-axis "ms" 0 --> 50 // 900 --> 1000
        bar [12, 30, 45, 950]
      `,
      {}
    );

    await expect(page.locator('g.left-axis g.axis-break path')).toHaveCount(2);
    await expect(page.locator('g.bottom-axis g.axis-break')).toHaveCount(0);
    await expect(page.locator('g.left-axis g.axisl-line path')).toHaveCount(2);
    await expect(page.locator('g.left-axis g.label text').filter({ hasText: /^50$/ })).toHaveCount(
      1
    );
    await expect(page.locator('g.left-axis g.label text').filter({ hasText: /^900$/ })).toHaveCount(
      1
    );
  });

  test('should not draw any point inside a numeric x axis break', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        title "Numeric x-axis with a break"
        x-axis "Elapsed (s)" 0 --> 10 // 90 --> 100
        y-axis "Load" 0 --> 100
        line [10, 20, 30, 40, 50, 60]
      `,
      {}
    );

    await expect(page.locator('g.bottom-axis g.axis-break path')).toHaveCount(2);
    const { points, gapStart, gapEnd } = await page.evaluate(() => {
      const path = document.querySelector('g.line-plot-0 path').getAttribute('d');
      const xs = [...path.matchAll(/[LM]\s*([\d.-]+)/g)].map((m) => Number(m[1]));
      const marks = [...document.querySelectorAll('g.bottom-axis g.axis-break path')].map((mark) =>
        mark.getBBox()
      );
      return {
        points: xs,
        gapStart: Math.min(...marks.map((m) => m.x)),
        gapEnd: Math.max(...marks.map((m) => m.x + m.width)),
      };
    });
    expect(points).toHaveLength(6);
    for (const x of points) {
      expect(x < gapStart || x > gapEnd).toBe(true);
    }
    expect(points.filter((x) => x < gapStart)).toHaveLength(3);
  });

  test('should mark breaks on both axes of a horizontal chart', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart horizontal
        title "Parameters over time"
        x-axis [Q1, Q2, //, Q9, Q10]
        y-axis "Parameters (B)" 0 --> 10 // 500 --> 600
        line [540, 575, 3.8, 1.7]
      `,
      {}
    );

    await expect(page.locator('g.left-axis g.axis-break path')).toHaveCount(2);
    await expect(page.locator('g.top-axis g.axis-break path')).toHaveCount(2);
    await expect(page.locator('g.bottom-axis g.axis-break')).toHaveCount(0);
  });

  test('should render a chart without breaks exactly as before', async ({ page }, testInfo) => {
    await imgSnapshotTest(
      page,
      testInfo,
      `
      xychart
        x-axis [a, b, c]
        y-axis 0 --> 10
        line [1, 2, 3]
      `,
      {}
    );

    await expect(page.locator('g.axis-break')).toHaveCount(0);
    await expect(page.locator('g.bottom-axis g.axis-line path')).toHaveCount(1);
  });
});
