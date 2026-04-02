// ✅ ENTRENAMIENTO TF=1h (ejecutar 1 vez/semana en admin-panel)
async function entrenarModeloTF1h() {
  console.log('🔄 Iniciando entrenamiento TF=1h (forzando CPU)...');
  
  // Forzar CPU (como validaste exitosamente)
  tf.ENV.set('WEBGL_VERSION', 0);
  await tf.setBackend('cpu');
  console.log(`✅ Backend: ${tf.getBackend()}`);
  
  // Descargar velas TF=1h
  const velas = await descargarVelasBinance('SOLUSDT', '1h', 8000);
  console.log(`✅ Descargadas ${velas.length} velas TF=1h`);
  
  // Preparar datos (misma lógica que tu sistema actual)
  const { xs, ys } = prepararDatosConEtiquetas(velas, 1.0); // OI placeholder
  
  // Balancear
  const { xsBalanceadas, ysBalanceadas } = balancearDataset(xs, ys);
  
  // Dividir train/val
  const split = Math.floor(xsBalanceadas.length * 0.8);
  const xTrain = xsBalanceadas.slice(0, split);
  const yTrain = ysBalanceadas.slice(0, split);
  const xVal = xsBalanceadas.slice(split);
  const yVal = ysBalanceadas.slice(split);
  
  // Crear y entrenar modelo
  const modelo = crearModelo(xTrain[0].length);
  console.log('🚀 Entrenando 50 epochs en CPU...');
  
  const historial = await modelo.fit(
    tf.tensor2d(xTrain),
    tf.tensor2d(yTrain),
    {
      epochs: 50,
      batchSize: 32,
      validationData: [tf.tensor2d(xVal), tf.tensor2d(yVal)],
      callbacks: {
        onEpochEnd: (epoch) => {
          if (epoch % 10 === 0 || epoch === 49) {
            console.log(`Epoch ${epoch+1}/50`);
          }
        }
      }
    }
  );
  
  // Guardar modelo específico para TF=1h
  await modelo.save('indexeddb://modelo-tf1h');
  
  // Métricas
  const loss = historial.history.loss[49];
  const acc = historial.history.acc[49];
  const valLoss = historial.history.val_loss[49];
  const valAcc = historial.history.val_acc[49];
  
  console.log('✅ ENTRENAMIENTO TF=1h COMPLETADO');
  console.log(`   Train Acc: ${(acc*100).toFixed(2)}% | Val Acc: ${(valAcc*100).toFixed(2)}%`);
  console.log(`   Modelo guardado en: indexeddb://modelo-tf1h`);
  
  return { modelo, historial };
}