const express = require("express");
const router = express.Router();
const Product = require("../models/Product");

const multer = require("multer");
const cloudinary = require("../config/cloudinary");

const upload = multer({ dest: "uploads/" });

router.get("/", async (req, res) => {
  try {
    const products = await Product.find().lean();
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
    res.json(products);
  } catch (error) {
    console.error("Product catalog lookup failed", { code: error.code, message: error.message });
    res.status(500).json({ error: "Unable to load products right now." });
  }
});

router.post("/", upload.single("image"), async (req, res) => {
  try {

    const result = await cloudinary.uploader.upload(req.file.path, {
      folder: "products"
    });

    const product = new Product({
      name: req.body.name,
      price: req.body.price,
      category: req.body.category,
      stock: req.body.stock || 0,
      image: result.secure_url
    });

    await product.save();

    res.json(product);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});
router.delete("/:id", async(req,res)=>{
  await Product.findByIdAndDelete(req.params.id);
  res.json({message:"Product deleted"});
});
// UPDATE ROUTE: Modify description text for an existing product item listing
router.put("/:id", async (req, res) => {
  try {
    const updates = {};
    if (Object.prototype.hasOwnProperty.call(req.body, "description")) {
      updates.description = req.body.description;
    }
    if (Object.prototype.hasOwnProperty.call(req.body, "category")) {
      const category = String(req.body.category || "").trim();
      if (!category) return res.status(400).json({ error: "Category is required" });
      updates.category = category;
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: "No product fields supplied" });
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true }
    );
    if (!updatedProduct) return res.status(404).json({ error: "Item listing not found" });
    res.json({ success: true, product: updatedProduct });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});
// FETCH SINGLE PRODUCT ROUTE: Get details for one specific item
router.get("/:id", async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "Product item not found" });
    }
    res.json(product);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});
module.exports = router;
