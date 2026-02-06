// Maria Cristina Zambon

//--------- 1. DATA PREPARATION -----------------
/* Define Area of Interest*/
// ADM0_NAME: Italy and ADM2_NAME = Udine
// defines the spatial boundary to filter satellite imagery, reducing processing
  var province = ee.FeatureCollection('FAO/GAUL/2015/level2')
                    .filter(ee.Filter.eq( 'ADM2_NAME','Udine'));
  Map.centerObject(province,9)
  Map.addLayer(province, {'color': 'red'}, 'province Udine');

//* HELPING FUNCTION FOR SENTINEL 2A  -- create a Cloud Mask
// clouds can distort reflectance values
        function maskS2clouds(image) { //it is a bitwise operation
          var qa = image.select('QA60'); //remove cloudy pixels with the QA60 bitmask mask
          var cloudBitMask = 1 << 10;
          var cirrusBitMask = 1 << 11;
          var mask = qa.bitwiseAnd(cloudBitMask).eq(0)
              .and(qa.bitwiseAnd(cirrusBitMask).eq(0));
          return image.updateMask(mask).divide(10000)
          .copyProperties(image, ['system:time_start']); //need to preserve this feature
        }

// Then we also add the ndvi function for Sentinel-2 (different bands with respect to Landsat)
// to capture vegetation health, which helps distinguish between land cover classes like urban vs. green areas
// NDVI = (NIR-R)/(NIR+R) : Band 8= NIR in Sentinel-2a!! while B4 = Red
     function addNDVI_Sentinel_2A(input) {
          var ndvi = input.normalizedDifference(['B8', 'B4']).rename("NDVI")
          return input.addBands(ndvi)
        }
// visualisation parameters for layers
var true_visual_Sentinel = { min: 0.0, max: 0.3, bands: ['B4', 'B3', 'B2']}; //B4 is red, B3 green, B2 blue
var ndvi_visual = {bands:['NDVI'], min:-1, max:1, palette:['blue', 'white', 'green']};

// Get the image collection from the satellite and apply Filters
var collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
                  .filterDate('2024-06-01', '2024-09-01') //Define the time period
                  .filterBounds(province) // get all images based on our geometry
                  .aside(print) //request to print the collection
                  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE',10))  //filter for the least cloudy

                  .map(maskS2clouds) //mask the clouds for each element of the collection
                  .map(addNDVI_Sentinel_2A) //add NDVI calculation for each image

                  .median() // median reducer - it takes the median pixel value at every location --> to reduce noise -> to get one composite image
                 .clip(province); //clip image according to AOI, cutting image based on the boundaries.
                 // cipping can be done only to images (not to image collection)

//show the layers in the map below
Map.addLayer(collection, true_visual_Sentinel, '1. True color',0);
Map.addLayer(collection, ndvi_visual, '2. NDVI',0)

/////////////* CLASSIFICATION */////////
// Choose the training and testing datasets >10/30 samples
// draw polygons for each class and put Propery=landcover and value 1/0ecc

 Map.addLayer(water.draw('blue'),{},'3. Water Polygons',0)
 Map.addLayer(vegetation.draw('green'),{},'4. Vegetation Polygons',0)
 Map.addLayer(urban.draw('yellow'),{},'5. Urban Polygons',0)

 // Define the spectral bands that will be used during the classification,
// Red (B4), Green (B3), Blue (B2) and Near-Infrared (B8)
// i could have used also B11 / B12 SWIR
var bandSentinel = ['B2', 'B3', 'B4', 'B8','NDVI'];

// SAMPLE the data  - Sample the created regions from the Sentinel image
//link spectral features with land cover labels (1=veg, 2=urban) using polygons that i drew manually
var sampledVegetation = collection.select(bandSentinel).sampleRegions({
       collection: vegetation,
       properties: ['landcover'],
       scale: 10
     });
  var sampledWater = collection.select(bandSentinel).sampleRegions({
       collection: water,
       properties: ['landcover'],
       scale: 10
     });
  var sampledUrban = collection.select(bandSentinel).sampleRegions({
       collection: urban,
       properties: ['landcover'],
       scale: 10
     });
var sampledSnow = collection.select(bandSentinel).sampleRegions({
       collection: snow,
       properties: ['landcover'],
       scale: 10
     });

// Split the data randomly for training set(80%) and testing (20%) for each sample polygon class
// this ensures statistical validity and reduces overfitting
 var threshold=0.8;
    var trainVegetation = sampledVegetation.randomColumn('random').filter(ee.Filter.lte('random',threshold));
    var testVegetation = sampledVegetation.randomColumn('random').filter(ee.Filter.gt('random', threshold));

    var trainWater = sampledWater.randomColumn('random').filter(ee.Filter.lte('random',threshold));
    var testWater = sampledWater.randomColumn('random').filter(ee.Filter.gt('random', threshold));

    var trainUrban = sampledUrban.randomColumn('random').filter(ee.Filter.lte('random',threshold));
    var testUrban = sampledUrban.randomColumn('random').filter(ee.Filter.gt('random', threshold));

    var trainSnow = sampledSnow.randomColumn('random').filter(ee.Filter.lte('random',threshold));
    var testSnow = sampledSnow.randomColumn('random').filter(ee.Filter.gt('random', threshold));

// Merge the 4 feature collections in one only for training and one only for testing
 var trainSentinel = trainVegetation.merge(trainWater).merge(trainUrban).merge(trainSnow);
 var testSentinel = testVegetation.merge(testWater).merge(testUrban).merge(testSnow);

/// TRAINING - classification with RF
// Train the RandomForest classifier with the train dataset
 var classifierSentinel = ee.Classifier.smileRandomForest(10).train({
  features: trainSentinel,
  classProperty: 'landcover',
  inputProperties: bandSentinel //same bands
});

  // Get a confusion matrix and compute the accuracy of the model performance:
  // Training accuracy indicates how well the model fits seen data
 print('Sentinel RandomForest error matrix: ', classifierSentinel.confusionMatrix());
 // diagonals are the correctly predicted values
 print('Sentinel RandomForest accuracy: ', classifierSentinel.confusionMatrix().accuracy()); //better if closer to 1


 ////// VALIDATION with test data
//  Classify the test sample, get a confusion matrix and compute the accuracy of the model test performance:
 // it takes the feature collection for testing and it classifies it using the model
   var testingSentinel = testSentinel.classify(classifierSentinel);
   var testAccuracySentinel = testingSentinel.errorMatrix('landcover', 'classification'); // 'label', then 'class'
// Test accuracy shows how well it generalizes to unseen pixels.
   print('Sentinel Test error matrix: ', testAccuracySentinel); //check if diagonal elements are higher - matches more reality
   print('Sentinel Test overall accuracy: ', testAccuracySentinel.accuracy());

  print('Train / test ratio', classifierSentinel.confusionMatrix().accuracy().divide(testAccuracySentinel.accuracy()));

  //Apply the classifier to the Sentinel image:
  //Important to provide the same bands with the same conventions
         var classified_2024 = collection.select(bandSentinel).classify(classifierSentinel);
// VISUALIZE the classified map
   // Define a color palette for the classification map
   //  vegetation: 0; urban: 1; water: 2 ; snow: 3;
   var palette = [
       'green', // vegetation 0
       'yellow', // urban 1
       'blue', // water 2
       'white', //snow 3
   ];

   Map.addLayer(classified_2024, {min: 0, max: 3, palette: palette}, 'Landcover Classification 2024 - Udine');

// Wednesday 2nd April - change to load the image for Lab2
// /Load the image back as a new dataset - in my assets in GEE
Export.image.toAsset({
   image: classified_2024,
   description: 'classified_2024',
   assetId: 'LAB/classified_2024',
   scale: 10,
   crs: 'EPSG:6708',
   region: province,
   maxPixels: 1e13
 })

