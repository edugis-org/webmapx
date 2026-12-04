# WebmapX Filter Tool

The `<webmapx-filter-tool>` (tool type `filter`) shows only the features of a layer that meet your conditions.

## Use

1. Choose a layer.
2. Choose an attribute, a test and a value. Add more conditions if you need them, and choose whether a feature must meet **all** of them or **any** one.
3. Press **Filter**. Press **Clear** to show everything again.

Tests for text: is, is not, contains, does not contain, starts with, ends with. Capitals make no difference. Tests for numbers: is, is not, less than, at most, more than, at least. Every attribute also has "has no value" and "has a value". A feature without a value never passes a number test.

## What it does to the layer

- The layer itself is filtered; no copy is made.
- **A filter the layer already has keeps working.** Yours comes on top: a feature must pass both.
- Closing the panel leaves the filter on. A permalink and a change of map engine keep it too. Removing the layer removes the filter.
- A GeoJSON layer reports how many features match. A tiled layer lists only the attributes and values found in the current view.
- A layer drawn from a remote style document (most vector basemaps) is not offered: its sublayers are not in the map's configuration.
- Buffer and Analysis read the whole data of a GeoJSON layer, also when it is filtered.

## Configuration

Add `{ "type": "filter" }` to a toolbar. There are no options.
