import {View, Text} from 'react-native';
import messages from '@makani/i18n/messages.json';
export default function Home() {
  return <View style={{flex: 1, alignItems: 'center', justifyContent: 'center'}}><Text>{messages.ar.web}</Text></View>;
}
