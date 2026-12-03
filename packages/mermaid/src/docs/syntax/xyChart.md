---
description: 'Draw bar and line charts with categorical or numeric x-axes, titles, horizontal or vertical orientation, and theming.'
---

# XY Chart

> In the context of mermaid-js, the XY chart is a comprehensive charting module that encompasses various types of charts that utilize both x-axis and y-axis for data representation. Presently, it includes two fundamental chart types: the bar chart and the line chart. These charts are designed to visually display and analyze data that involve two numerical variables.

> It's important to note that while the current implementation of mermaid-js includes these two chart types, the framework is designed to be dynamic and adaptable. Therefore, it has the capacity for expansion and the inclusion of additional chart types in the future. This means that users can expect an evolving suite of charting options within the XY chart module, catering to various data visualization needs as new chart types are introduced over time.

## Example

```mermaid-example
xychart
    title "Sales Revenue"
    x-axis [jan, feb, mar, apr, may, jun, jul, aug, sep, oct, nov, dec]
    y-axis "Revenue (in $)" 4000 --> 11000
    bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000]
    line [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000]
```

## Syntax

```note
All text values that contain only one word can be written without `"`. If a text value has many words in it, specifically if it contains spaces, enclose the value in `"`
```

### Orientations

The chart can be drawn horizontal or vertical, default value is vertical.

```
xychart horizontal
...
```

### Title

The title is a short description of the chart and it will always render on top of the chart.

#### Example

```
xychart
    title "This is a simple example"
    ...
```

```note
If the title is a single word one no need to use `"`, but if it has space `"` is needed
```

### x-axis

The x-axis primarily serves as a categorical value, although it can also function as a numeric range value when needed.

#### Example

1. `x-axis title min --> max` x-axis will function as numeric with the given range
2. `x-axis "title with space" [cat1, "cat2 with space", cat3]` x-axis if categorical, categories are text type

### y-axis

The y-axis is employed to represent numerical range values, it cannot have categorical values.

#### Example

1. `y-axis title min --> max`
2. `y-axis title` it will only add the title, the range will be auto generated from data.

```note
Both x and y axis are optional if not provided we will try to create the range
```

### Line chart

A line chart offers the capability to graphically depict lines.

#### Example

1. `line [2.3, 45, .98, -3.4]` it can have all valid numeric values.
2. `line "series name" [2.3, 45, .98, -3.4]` adds the line to the legend.

### Bar chart

A bar chart offers the capability to graphically depict bars.

#### Example

1. `bar [2.3, 45, .98, -3.4]` it can have all valid numeric values.
2. `bar "series name" [2.3, 45, .98, -3.4]` adds the bar to the legend.

### Legend (v11.17.0+)

Named line and bar plots are automatically shown in a legend. Unnamed plots are omitted from the legend.

```mermaid-example
xychart-beta
  title "An Example Chart"
  x-axis ["90d", "60d", "30d", "7d", "1d", "Current"]
  y-axis "Seconds" 0 --> 198.2
  line "avg" [48.1, 41.5, 45.7, 72.8, 67.7, 59.9]
  line "p50" [38.2, 36.8, 39.7, 54.5, 49.0, 38.4]
  line "p95" [112.2, 75.3, 103.0, 177.0, 180.2, 109.4]
```

#### Simplest example

The only two things required are the chart name (`xychart`) and one data set. So you will be able to draw a chart with a simple config like

```
xychart
    line [+1.3, .6, 2.4, -.34]
```

## Chart Configurations

| Parameter                | Description                                                   | Default value |
| ------------------------ | ------------------------------------------------------------- | :-----------: |
| width                    | Width of the chart                                            |      700      |
| height                   | Height of the chart                                           |      500      |
| titlePadding             | Top and Bottom padding of the title                           |      10       |
| titleFontSize            | Title font size                                               |      20       |
| showTitle                | Title to be shown or not                                      |     true      |
| showLegend               | Legend to be shown for named plots or not                     |     true      |
| legendFontSize           | Legend font size                                              |      14       |
| legendPadding            | Padding around the legend                                     |      10       |
| xAxis                    | xAxis configuration                                           |  AxisConfig   |
| yAxis                    | yAxis configuration                                           |  AxisConfig   |
| chartOrientation         | 'vertical' or 'horizontal'                                    |  'vertical'   |
| plotReservedSpacePercent | Minimum space plots will take inside the chart                |      50       |
| showDataLabel            | Should show the value corresponding to the bar within the bar |     false     |
| showDataLabelOutsideBar  | If showing data label then show it outside the bar.           |     false     |

### AxisConfig

| Parameter     | Description                                                  | Default value |
| ------------- | ------------------------------------------------------------ | :-----------: |
| showLabel     | Show axis labels or tick values                              |     true      |
| labelFontSize | Font size of the label to be drawn                           |      14       |
| labelPadding  | Top and Bottom padding of the label                          |       5       |
| showTitle     | Axis title to be shown or not                                |     true      |
| titleFontSize | Axis title font size                                         |      16       |
| titlePadding  | Top and Bottom padding of Axis title                         |       5       |
| showTick      | Tick to be shown or not                                      |     true      |
| tickLength    | How long the tick will be                                    |       5       |
| tickWidth     | How width the tick will be                                   |       2       |
| showAxisLine  | Axis line to be shown or not                                 |     true      |
| axisLineWidth | Thickness of the axis line                                   |       2       |
| labelRotation | Label rotation in degrees (only applicable on bottom X axis) |       0       |

## Chart Theme Variables

Themes for xychart reside inside the `xychart` attribute, allowing customization through the following syntax:

```yaml
---
config:
  themeVariables:
    xyChart:
      titleColor: '#ff0000'
---
```

| Parameter        | Description                                               |
| ---------------- | --------------------------------------------------------- |
| backgroundColor  | Background color of the whole chart                       |
| titleColor       | Color of the Title text                                   |
| dataLabelColor   | Color of the Data labels (if shown)                       |
| legendTextColor  | Color of the legend text                                  |
| xAxisLabelColor  | Color of the x-axis labels                                |
| xAxisTitleColor  | Color of the x-axis title                                 |
| xAxisTickColor   | Color of the x-axis tick                                  |
| xAxisLineColor   | Color of the x-axis line                                  |
| yAxisLabelColor  | Color of the y-axis labels                                |
| yAxisTitleColor  | Color of the y-axis title                                 |
| yAxisTickColor   | Color of the y-axis tick                                  |
| yAxisLineColor   | Color of the y-axis line                                  |
| plotColorPalette | String of colors separated by comma e.g. "#f3456, #43445" |

### Setting Colors for Lines and Bars

To set the color for lines and bars, use the `plotColorPalette` parameter. Colors in the palette will correspond sequentially to the elements in your chart (e.g., first bar/line will use the first color specified in the palette).

```mermaid-example
---
config:
  themeVariables:
    xyChart:
      plotColorPalette: '#000000, #0000FF, #00FF00, #FF0000'
---
xychart
title "Different Colors in xyChart"
x-axis "categoriesX" ["Category 1", "Category 2", "Category 3", "Category 4"]
y-axis "valuesY" 0 --> 50
%% Black line
line [10,20,30,40]
%% Blue bar
bar [20,30,25,35]
%% Green bar
bar [15,25,20,30]
%% Red line
line [5,15,25,35]
```

## Displaying individual values on a bar chart (v11.14.0+)

To show the value corresponding to a bar specify `showDataLabel: true`.

```mermaid-example
---
config:
    xyChart:
        showDataLabel: true
---
xychart
    title "Genres in top 100 book survey of 2025"
    x-axis [comedy, romance, mystery, crime, "non fiction", other]
    y-axis "Number of Books" 0 --> 30
    bar [12,2,20,25,17,24]
```

Labels are shown within the bar by default. To show the labels outside the bar, specify `showDataLabelOutsideBar: true`.

```mermaid-example
---
config:
    xyChart:
        showDataLabel: true
        showDataLabelOutsideBar: true
---
xychart
    title "Genres in top 100 book survey of 2025"
    x-axis [comedy, romance, mystery, crime, "non fiction", other]
    y-axis "Number of Books" 0 --> 30
    bar [12,2,20,25,17,24]
```

## Per-point text labels for line charts (v11.16.0+)

Each data point in a `line` can optionally include a quoted string label after the numeric value. Labels render above points in vertical orientation, or to the right in horizontal orientation, using the line's stroke color.

```mermaid-example
xychart
    title "Smallest AI models scoring above 60% on MMLU"
    x-axis "Date" ["Apr 2022", "Feb 2023", "Jul 2023", "Sep 2023", "Apr 2024"]
    y-axis "Parameters (B)" 0 --> 600
    line [540 "PaLM", 65 "LLaMA-65B", 34 "Llama 2 34B", 7 "Mistral 7B", 3.8 "Phi-3-mini"]
```

Labels are optional per point — you can mix labeled and unlabeled values:

```mermaid-example
xychart
    title "Quarterly Performance"
    x-axis [Q1, Q2, Q3, Q4]
    y-axis "Revenue ($M)" 0 --> 100
    line [25 "Launch", 45, 72, 90 "Target Hit"]
```

Existing syntax without labels continues to work unchanged.

```note
Point labels use a fixed font size of 12px. In vertical charts, labels appear above each point. In horizontal charts, labels appear to the right. Labels are currently supported on `line` plots only; the syntax is accepted on `bar` plots but labels are ignored.
```

## Axis breaks (v<MERMAID_RELEASE_VERSION>+)

An axis can skip a run of categories or a range of values. The skipped part takes up a fixed, small amount of space and the axis line shows a break marker (`//`) where the skip happens. This is useful when a series has a dense, regular stretch followed by sparse updates, or when the data sits in two distant value ranges.

In the syntax, `//` marks the break.

### Breaks on a category axis

Put `//` between two categories of a band `x-axis`. The break adds one extra step of space between its neighbours and has no label of its own, so it does not count as a data point.

```mermaid-example
xychart
    title "Weekly visits"
    x-axis [W1, W2, W3, W4, //, W40, W41, W42]
    y-axis "Visits" 0 --> 200
    line [12, 18, 25 "launch", 31, 140, 152 "latest", 160]
```

A leading, trailing or repeated `//` has nothing to separate and is ignored.

### Breaks on a numeric axis

On a numeric axis, write each visible range and separate them with `//`: `0 --> 50 // 900 --> 1000` shows 0 to 50 and 900 to 1000 and removes everything in between. Several breaks are allowed. The visible ranges share the axis length in proportion to their span, minus a fixed gap for each break.

```mermaid-example
xychart
    title "Request latency"
    x-axis [p50, p90, p99, p999]
    y-axis "ms" 0 --> 50 // 900 --> 1000
    bar [12, 30, 45, 950]
```

Breaks must be in ascending order, must not overlap and must lie strictly inside the axis range. Otherwise the diagram fails to render with a message that names the invalid break.

```note
Breaks work on both axes and in both orientations. Bars and lines that cross a break are drawn continuously across the gap, so readers should rely on the break marker to see that the scale is not continuous there. A value on a `y-axis` that falls inside a skipped range is drawn inside the gap, so keep values within the visible ranges. When a numeric `x-axis` has breaks, the data points are spread evenly over the visible ranges only.
```

## Example on config and theme

```mermaid-example
---
config:
    xyChart:
        width: 900
        height: 600
        showDataLabel: true
    themeVariables:
        xyChart:
            titleColor: "#ff0000"
---
xychart
    title "Sales Revenue"
    x-axis [jan, feb, mar, apr, may, jun, jul, aug, sep, oct, nov, dec]
    y-axis "Revenue (in $)" 4000 --> 11000
    bar [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000]
    line [5000, 6000, 7500, 8200, 9500, 10500, 11000, 10200, 9200, 8500, 7000, 6000]
```
