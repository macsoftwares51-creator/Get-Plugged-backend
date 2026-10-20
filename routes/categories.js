const express = require("express");
const router = express.Router();
const Category = require("../models/Category");
const Product = require("../models/Product");

const cleanName = (value) => String(value || "").trim().replace(/\s+/g, " ");

router.get("/", async (_req, res) => {
  try {
    const [savedCategories, productCategories] = await Promise.all([
      Category.find().sort({ name: 1 }).lean(),
      Product.aggregate([
        { $match: { category: { $exists: true, $nin: [null, ""] } } },
        { $group: { _id: "$category", productCount: { $sum: 1 } } }
      ])
    ]);

    const savedByName = new Map(savedCategories.map((category) => [category.name, category]));
    const countsByName = new Map(productCategories.map((category) => [category._id, category.productCount]));

    productCategories.forEach(({ _id }) => {
      if (!savedByName.has(_id)) savedByName.set(_id, { name: _id, _id: null });
    });

    res.json(
      [...savedByName.values()]
        .map((category) => ({
          _id: category._id,
          name: category.name,
          productCount: countsByName.get(category.name) || 0
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: "Category name is required" });

    const existing = await Category.findOne({ name });
    if (existing) return res.status(409).json({ error: "Category already exists" });

    const category = await Category.create({ name });
    res.status(201).json({ _id: category._id, name: category.name, productCount: 0 });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "Category already exists" });
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

router.delete("/:name", async (req, res) => {
  try {
    const name = cleanName(decodeURIComponent(req.params.name));
    const replacement = cleanName(req.body?.replacement);
    if (!name) return res.status(400).json({ error: "Category name is required" });
    if (replacement && replacement === name) {
      return res.status(400).json({ error: "Replacement category must be different" });
    }

    const productCount = await Product.countDocuments({ category: name });
    if (productCount > 0 && !replacement) {
      return res.status(400).json({ error: "Choose a replacement category first" });
    }

    if (productCount > 0) {
      await Product.updateMany({ category: name }, { $set: { category: replacement } });
    }
    await Category.deleteOne({ name });

    res.json({ success: true, moved: productCount, replacement: replacement || null });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
