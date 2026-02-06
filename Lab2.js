// Maria Cristina Zambon

/* Define Area of Interest*/
// ADM0_NAME: Italy and ADM2_NAME = Udine
  var province = ee.FeatureCollection('FAO/GAUL/2015/level2')
                    .filter(ee.Filter.eq( 'ADM2_NAME','Udine'));

//Centering and adding it to the map helps visually confirm that the boundary is correct before further analysis.
  Map.centerObject(province,9)
  Map.addLayer(province, {'color': 'red'}, 'province Udine');

// VISUALIZE the classified map to check it is loaded correctly
   // Define a color palette for the classification map
   //  vegetation: 0; urban: 1; water: 2 ; snow: 3;
   var palette = [
       'green', // vegetation 0
       'yellow', // urban 1
       'blue', // water 2
       'white', //snow 3
   ];
  Map.addLayer(classified_2024, {min: 0, max: 3, palette: palette}, 'Landcover Classification 2024 - Udine');

//Calculate the total Urban Area
  //Mask all pixels labeled as 'urban' (class 1) (binary mask where only urban ixels are set to 1
  // then multiplies this mask by the area of each pixel (based on sentinel resolution of 10m)- converting m² to km²
  // The result is an image where each urban pixel holds its area in km², and non-urban pixels are 0
  var urbanStats = classified_2024.eq(1).multiply(ee.Image.pixelArea().divide(1e6));

  //use the sum reducer to sum all pixel area values in the image
  var urbanArea = urbanStats.reduceRegion({ // it returns a dictionary
    reducer: ee.Reducer.sum(),
    geometry: province,
    scale: 10, //spatial resolution
    maxPixels: 1e13
  }).getNumber('classification'); //from the key in dictionary

//Calculate the area of the province
var provinceArea = province.geometry().area().divide(1e6);

print('Province Area (Udine) in km²:', provinceArea); //result is 4818 km so almost good as online it isays 4900
print('Total Urban Area in Udine [km²]:', urbanArea);  // 406

// Mask only urban areas (urban class = 1) - to keep urban pixels
// This filtered layer is useful for visual validation and comparison with external datasets
var urban_only = classified_2024.updateMask(classified_2024.eq(1));

// Add the urban-only map to the interface
Map.addLayer(urban_only, {palette: 'yellow'}, 'My Urban Areas in Udine - 2024');

// Find the matching classified image in the Dynamic World collection
// to benchmark my classification
// Construct a collection of corresponding Dynamic World for inspection
var dw_image = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
                  .filterDate('2016-06-01', '2016-09-01') //filter by new time period
                  .filterBounds(province)
                 .median() //it reduces to an image
                .clip(province)
                .select('built');
      // The "built" band in DW dataset in RED = my Urban

Map.addLayer(dw_image, { min: 0, max: 1, palette: ['white', 'red'] }, 'DW Built Areas in Udine - 2016');

// built #c4281b	class 6

// Compute built-up area from Dynamic World
//same logic as before : mask the built-up areas, compute pixel area, and sum it over the province
var area_dw = dw_image.multiply(ee.Image.pixelArea()).reduceRegion({
  reducer: ee.Reducer.sum(),
  geometry: province,
  scale: 10,  // Dynamic World dataset resolution
  maxPixels: 1e13
}).get('built');  // Dynamic World’s "built" band

print("Built-Up Area (Dynamic World 2016) [km²]:", ee.Number(area_dw).divide(1e6));

// Compute the difference between Lab 1 and Dynamic World built-up area
var difference = (ee.Number(area_dw)).divide(1e6).subtract(urbanArea);
print("Built-Up Area Difference [km²]:", difference);

// Bonus: Visualize the difference in built-up area
  //Red mean more urban in 2024, blue indicates more in 2016, and white suggests no change
var diffImage = urban_only.subtract(dw_image); //subtract for each band
Map.addLayer(diffImage, {min: -1, max: 1, palette: ['blue', 'white', 'red']}, 'Built-Up Difference');


