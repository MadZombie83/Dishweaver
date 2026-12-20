package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.Arrays;

public class RecipeSlideReaderTest {
    private RecipeSlideReader.Part part(String text, int x, int y, int font) { return new RecipeSlideReader.Part(text, x, y, x + 70, y + 30, font); }
    @Test public void recipeCardsKeepWrappedLabelsAndReadColumnsInOrder() {
        String text = RecipeSlideReader.format(Arrays.asList(
            part("Chicken Casserole", 50, 60, 40), part("Doritos", 50, 5, 55), part("Family favorite", 300, 10, 10),
            part("Ingredients", 5, 150, 20), part("Campbell's", 120, 170, 10),
            part("1 cup\nsour cream", 120, 208, 10), part("3 cups\ncooked chicken", 5, 210, 10),
            part("1 tsp\nseasoning", 120, 305, 10), part("1/2 cup\nonion", 5, 300, 10),
            part("Instructions", 5, 400, 20), part("Bake at 350 degrees\nfor 20-25 minutes.", 150, 510, 10), part("In a bowl, mix\nchicken and cream.", 5, 515, 10),
            part("Good Food Cozy Nights", 5, 600, 10)));
        assertEquals("Doritos Chicken Casserole\nIngredients\n3 cups cooked chicken\n1 cup sour cream\n1/2 cup onion\n1 tsp seasoning\nInstructions\nIn a bowl, mix chicken and cream.\nBake at 350 degrees for 20-25 minutes.", text);
    }
    @Test public void procedureHeadingReadsColumnsAndSkipsSidebarNotes() {
        String text = RecipeSlideReader.format(Arrays.asList(
            part("Potato Bake", 200, 60, 40),
            part("Ingredients", 200, 150, 20), part("2 cups potatoes", 200, 200, 10), part("1 tbsp butter", 200, 240, 10),
            part("Procedure", 200, 300, 20),
            part("Keep the heat low.", 5, 340, 10), part("Season the potatoes.", 200, 350, 10), part("Toss gently.", 200, 420, 10)));
        assertEquals("Potato Bake\nIngredients\n2 cups potatoes\n1 tbsp butter\nInstructions\nSeason the potatoes.\nToss gently.", text);
    }
    @Test public void ordinaryWordsAreNotMistakenForAProcedureHeading() {
        String text = RecipeSlideReader.format(Arrays.asList(
            part("Potato Bake", 200, 60, 40), part("Ingredients", 200, 150, 20), part("2 cups potatoes", 200, 200, 10),
            part("Produce", 200, 300, 20), part("Wash the potatoes.", 200, 350, 10)));
        assertEquals("Potato Bake\nIngredients\n2 cups potatoes\nProduce\nWash the potatoes.", text);
    }
    @Test public void coverWithoutRecipeHeadingsIsNotInventedIntoARecipe() {
        assertEquals("Fall Favorites\nCasseroles", RecipeSlideReader.format(Arrays.asList(part("Casseroles", 0, 100, 20), part("Fall Favorites", 0, 0, 40))));
    }
}
