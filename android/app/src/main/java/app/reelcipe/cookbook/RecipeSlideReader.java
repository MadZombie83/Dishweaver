package app.reelcipe.cookbook;

import android.graphics.Rect;
import com.google.mlkit.vision.text.Text;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;
import java.text.Normalizer;

final class RecipeSlideReader {
    static final class Part {
        final String text;
        final int left, top, right, bottom, font;
        Part(String text, int left, int top, int right, int bottom, int font) {
            this.text = text.trim(); this.left = left; this.top = top; this.right = right; this.bottom = bottom; this.font = font;
        }
    }
    private static final Pattern COOKING = Pattern.compile("\\b(mix|combine|stir|spread|top|pour|bake|cook|heat|place|add|whisk|fry|serve|cover|sprinkle|layer|preheat|brown|drain|simmer|melt|roast|boil|saute|saut\u00e9|chop|dice|slice|toss|blend|season|warm|let|marinate|fold|garnish|transfer|reserve|spray|dot|allow|air fry|roll|rest|chill|cool|refrigerate|freeze|shape|divide|scoop|drop|press|brush|drizzle|arrange|microwave|grill|steam|knead)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern AMOUNT = Pattern.compile("^[^a-z0-9]*(?:[0-9\\u00bc\\u00bd\\u00be\\u2153\\u2154\\u215b]|extra\\b|salt\\b|pepper\\b)", Pattern.CASE_INSENSITIVE);
    static String read(Text recognized) {
        ArrayList<Part> parts = new ArrayList<>(), lines = new ArrayList<>();
        for (Text.TextBlock block : recognized.getTextBlocks()) {
            Rect box = block.getBoundingBox(); if (box == null) continue;
            int font = 0;
            for (Text.Line line : block.getLines()) if (line.getBoundingBox() != null) font = Math.max(font, line.getBoundingBox().height());
            parts.add(new Part(block.getText(), box.left, box.top, box.right, box.bottom, font));
            for (Text.Line line : block.getLines()) {
                ArrayList<Text.Element> words = new ArrayList<>(line.getElements()); words.removeIf(word -> word.getBoundingBox() == null); words.sort(Comparator.comparingInt(word -> word.getBoundingBox().left));
                StringBuilder value = new StringBuilder(); Rect area = null;
                for (Text.Element word : words) {
                    Rect bounds = word.getBoundingBox();
                    if (area != null && bounds.left - area.right > Math.max(12, bounds.height() * 1.2)) {
                        lines.add(new Part(value.toString(), area.left, area.top, area.right, area.bottom, area.height())); value.setLength(0); area = null;
                    }
                    if (value.length() > 0) value.append(' '); value.append(word.getText());
                    if (area == null) area = new Rect(bounds); else area.union(bounds);
                }
                if (area != null) lines.add(new Part(value.toString(), area.left, area.top, area.right, area.bottom, area.height()));
            }
        }
        return format(parts, lines);
    }
    static String format(List<Part> input) {
        return format(input, input);
    }
    private static String letters(String text) { return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("[^a-zA-Z]", "").toLowerCase(java.util.Locale.ROOT); }
    private static boolean heading(String text, String word) {
        String value = letters(text); if (Math.abs(value.length() - word.length()) > 3) return false;
        if (word.equals("ingredients") && !value.matches("^(?:in|ln|vin|ning).*")) return false;
        if (word.equals("instructions") && !value.contains("nst") && !value.contains("nsb")) return false;
        if ((word.equals("directions") || word.equals("method")) && !value.equals(word)) return false;
        if (word.equals("procedure") && !value.startsWith("proc")) return false;
        int[] row = new int[word.length() + 1]; for (int j = 0; j < row.length; j++) row[j] = j;
        for (int i = 1; i <= value.length(); i++) {
            int previous = row[0]; row[0] = i;
            for (int j = 1; j <= word.length(); j++) { int old = row[j]; row[j] = Math.min(Math.min(row[j] + 1, row[j - 1] + 1), previous + (value.charAt(i - 1) == word.charAt(j - 1) ? 0 : 1)); previous = old; }
        }
        return row[word.length()] <= 3;
    }
    private static String format(List<Part> input, List<Part> lineParts) {
        ArrayList<Part> parts = new ArrayList<>(input); parts.removeIf(part -> part.text.isEmpty());
        parts.sort(Comparator.comparingInt((Part part) -> part.top).thenComparingInt(part -> part.left));
        ArrayList<Part> orderedLines = new ArrayList<>(lineParts); orderedLines.sort(Comparator.comparingInt(part -> part.top));
        Part ingredients = orderedLines.stream().filter(part -> heading(part.text, "ingredients")).reduce((first, last) -> last).orElse(null);
        Part instructions = orderedLines.stream().filter(part -> heading(part.text, "instructions") || heading(part.text, "directions") || heading(part.text, "method") || heading(part.text, "procedure")).findFirst().orElse(null);
        if (ingredients == null || instructions == null || ingredients.top >= instructions.top) {
            StringBuilder text = new StringBuilder(); for (Part part : parts) append(text, part.text); return text.toString();
        }
        ArrayList<Part> title = new ArrayList<>(), amounts = new ArrayList<>(), steps = new ArrayList<>();
        for (Part part : orderedLines) if (part.top < ingredients.top) title.add(part);
        for (Part part : parts) if (part.top > instructions.bottom && inColumn(part, instructions)) steps.add(part);
        for (Part part : lineParts) if (part.top > ingredients.bottom && part.top < instructions.top && inColumn(part, ingredients)) amounts.add(part);
        int largestFont = title.stream().mapToInt(part -> part.font).max().orElse(0);
        Part mainTitle = title.stream().max(Comparator.comparingInt(part -> part.font)).orElse(null);
        title.removeIf(part -> part.font < largestFont * .45 || (mainTitle != null && Math.min(part.right, mainTitle.right) - Math.max(part.left, mainTitle.left) < Math.min(part.right - part.left, mainTitle.right - mainTitle.left) * .3));
        StringBuilder text = new StringBuilder();
        append(text, String.join(" ", title.stream().map(part -> part.text.replace('\n', ' ')).toArray(String[]::new)));
        append(text, "Ingredients");
        // Wrapped labels stay together, then horizontal rows read left-to-right.
        for (Part part : rows(labels(amounts))) append(text, part.text.replace('\n', ' '));
        append(text, "Instructions");
        List<Part> paragraphs = paragraphs(steps); paragraphs.sort(Comparator.comparingInt((Part part) -> part.left).thenComparingInt(part -> part.top));
        for (Part part : paragraphs) if (COOKING.matcher(part.text).find()) append(text, part.text.replace('\n', ' '));
        return text.toString();
    }
    /** Sidebar notes left of the recipe column are not ingredients or steps. */
    private static boolean inColumn(Part part, Part heading) {
        return part.right > heading.left - Math.max(20, heading.font * 2);
    }
    private static List<Part> labels(List<Part> parts) {
        ArrayList<Part> anchors = new ArrayList<>();
        parts.sort(Comparator.comparingInt((Part part) -> part.top));
        for (Part part : parts) {
            if (!AMOUNT.matcher(part.text).find() || part.text.matches("(?s)^[0-9/., ]+$") || part.text.matches("(?s)^\\d+%.*")) continue;
            boolean continuation = part.text.matches("(?i)^(salt|pepper)\\b.*") && anchors.stream().anyMatch(anchor -> part.top > anchor.top && part.top - anchor.top < anchor.font * 3 && Math.abs((part.left + part.right - anchor.left - anchor.right) / 2.0) < Math.max(15, anchor.font * 3));
            if (!continuation) anchors.add(part);
        }
        anchors.sort(Comparator.comparingInt((Part part) -> part.top));
        ArrayList<StringBuilder> values = new ArrayList<>(); for (Part part : anchors) values.add(new StringBuilder(part.text.replace('\n', ' ')));
        parts.sort(Comparator.comparingInt((Part part) -> part.top).thenComparingInt(part -> part.left));
        for (Part part : parts) {
            if (anchors.contains(part)) continue;
            int best = -1; double score = Double.MAX_VALUE;
            for (int index = 0; index < anchors.size(); index++) {
                Part anchor = anchors.get(index); int dy = part.top - anchor.top;
                double dx = Math.abs((part.left + part.right) / 2.0 - (anchor.left + anchor.right) / 2.0);
                if (dy < Math.max(2, anchor.font / 2) || dy > Math.max(30, anchor.font * 5) || dx > Math.max(anchor.right - anchor.left, part.right - part.left) * .75) continue;
                double cost = dx * 3 + dy;
                if (cost < score) { score = cost; best = index; }
            }
            if (best >= 0) values.get(best).append(' ').append(part.text.replace('\n', ' '));
        }
        ArrayList<Part> result = new ArrayList<>();
        for (int index = 0; index < anchors.size(); index++) {
            Part part = anchors.get(index); String text = values.get(index).toString();
            if (text.matches("(?i)^\\d+(?:[./]\\d+)?\\s*(?:[o0]z|cups?|tsp|tbsp|lb|g)\\s*$")) continue;
            result.add(new Part(text, part.left, part.top, part.right, part.bottom, part.font));
        }
        result.removeIf(part -> part.text.matches("(?i)^(salt|pepper)$") && result.stream().anyMatch(other -> other != part && other.text.toLowerCase(java.util.Locale.ROOT).contains(part.text.toLowerCase(java.util.Locale.ROOT))));
        return result;
    }
    private static List<Part> paragraphs(List<Part> input) {
        ArrayList<Part> result = new ArrayList<>(); input.sort(Comparator.comparingInt((Part part) -> part.top));
        for (Part part : input) {
            if (part.text.matches("[^a-zA-Z]*") || part.text.matches("(?i)^(good food|cozy|easy meals|full hearts|dig\\b).*")) continue;
            int target = -1;
            for (int index = 0; index < result.size(); index++) {
                Part before = result.get(index); int overlap = Math.min(part.right, before.right) - Math.max(part.left, before.left);
                if (overlap > Math.min(part.right - part.left, before.right - before.left) * .6 && part.right - part.left < (before.right - before.left) * 1.6 && part.font <= before.font * 1.4 && part.top >= before.top && part.top - before.bottom < Math.max(10, before.font * 3)) { target = index; break; }
            }
            if (target < 0) result.add(part);
            else { Part before = result.get(target); result.set(target, new Part(before.text + " " + part.text, Math.min(before.left, part.left), before.top, Math.max(before.right, part.right), Math.max(before.bottom, part.bottom), before.font)); }
        }
        return result;
    }
    private static List<Part> rows(List<Part> parts) {
        parts.sort(Comparator.comparingInt((Part part) -> part.top).thenComparingInt(part -> part.left));
        ArrayList<Part> result = new ArrayList<>(); int start = 0;
        while (start < parts.size()) {
            int end = start + 1, tolerance = Math.max(4, parts.get(start).font * 2);
            while (end < parts.size() && parts.get(end).top - parts.get(start).top <= tolerance) end++;
            ArrayList<Part> row = new ArrayList<>(parts.subList(start, end)); row.sort(Comparator.comparingInt(part -> part.left)); result.addAll(row); start = end;
        }
        return result;
    }
    private static void append(StringBuilder text, String value) { if (!value.isEmpty()) { if (text.length() > 0) text.append('\n'); text.append(value); } }
}
