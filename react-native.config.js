module.exports = {
  project: {
    ios: {},
    android: {},
  },
  dependencies: {
    '@invertase/react-native-apple-authentication': {
      platforms: {android: null},
    },
    // ANTICHAT: no Firebase on either platform. Its App Check module asks for
    // the default FirebaseApp in its constructor and takes the whole React
    // host down when Firebase was never initialised (we removed the init
    // provider); on iOS it would only ship unused SDKs.
    '@react-native-firebase/app': {platforms: {android: null, ios: null}},
    '@react-native-firebase/app-check': {platforms: {android: null, ios: null}},
  },
  assets: ['./src/assets/fonts'],
};
