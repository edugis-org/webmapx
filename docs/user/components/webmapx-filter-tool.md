# WebmapX Filter Tool

The `<webmapx-filter-tool>` (tool type `filter`) shows only the features of a layer that meet your conditions.

## Use

1. Choose a layer.
2. Choose an attribute, a test and a value. Add more conditions if you need them, and choose whether a feature must meet **all** of them or **any** one.
3. Press **Filter**.

Tests for text: is, is not, contains, does not contain, starts with, ends with. Capitals make no difference. Tests for numbers: is, is not, less than, at most, more than, at least. Every attribute also has "has no value" and "has a value". A feature without a value never passes a number test.

## What it does

A filter is a filter: a feature that does not pass is not there, for every tool — editing, buffer, analysis, info — for as long as the filter is on.

- **By default you get a new layer**, named after the original and the filter (for example "World countries: NAME is Egypt"). It holds only the features that pass and looks like the original, which is hidden. Show the original again in the legend; remove the new layer there when you are done with it.
- **Filter this layer itself** filters the layer you chose instead. The features that do not pass are gone from it until you press **Clear**. If another layer on the map uses the same data, that layer is not affected.
- **A filter the layer already has keeps working.** Yours comes on top: a feature must pass both.
- Closing the panel leaves the filter on. A permalink keeps it, and so does switching to another map engine.
- A GeoJSON layer reports how many features match. A tiled layer lists only the attributes and values found in the current view, and is filtered as it is drawn: tools read a tiled layer from what is drawn, so they see only what passes too.
- A layer drawn from a remote style document (most vector basemaps) is not offered: its sublayers are not in the map's configuration.

## Configuration

Add `{ "type": "filter" }` to a toolbar. There are no options.
